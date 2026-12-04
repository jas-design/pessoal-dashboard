create table public.document_mvp_historical_layouts (
  document_id uuid not null references public.documents(id),
  source_etag text not null,
  source_sha256 text not null check (source_sha256 ~ '^[0-9a-f]{64}$'),
  parser_profile text not null check (parser_profile = 'kawana-management-report'),
  lease_token uuid unique,
  attempted_at timestamptz,
  primary key (document_id, source_etag)
);
alter table public.document_mvp_historical_layouts enable row level security;
revoke all on public.document_mvp_historical_layouts from public, anon, authenticated, service_role;
grant select, update (lease_token, attempted_at) on public.document_mvp_historical_layouts to service_role;

-- Register only versions backed by the completed pilot. The result check keeps them out of the queue.
insert into public.document_mvp_historical_layouts (document_id, source_etag, source_sha256, parser_profile)
select document_id, source_etag, evidence->>'source_sha256', 'kawana-management-report'
from public.document_mvp_text_results
where parser_version = 'kawana-12a3-historical-review-v1'
  and evidence->>'template' = 'kawana_historical_review'
  and evidence->>'source_sha256' ~ '^[0-9a-f]{64}$';

-- Historical evidence comes from the original XLSX and does not depend on text ingestion.
create policy mvp_historical_results_owner on public.document_mvp_text_results for select to authenticated
using (parser_version = 'kawana-12a3-historical-review-v1' and owner_id = (select auth.uid()) and exists (
  select 1 from public.documents d where d.id = document_id and not d.is_deleted
    and d.owner_id = document_mvp_text_results.owner_id and d.company_id = document_mvp_text_results.company_id
    and d.source_etag = document_mvp_text_results.source_etag
));

create function public.document_mvp_begin_historical(
  p_owner_id uuid, p_document_id uuid default null, p_source_etag text default null
) returns jsonb language plpgsql security invoker set search_path = '' as $$
declare picked record; token uuid := gen_random_uuid();
begin
  if p_owner_id is null or (p_document_id is null) <> (p_source_etag is null) then
    raise exception 'invalid_historical_target';
  end if;
  if not pg_try_advisory_xact_lock(hashtextextended('mvp-batch:' || p_owner_id::text,0))
    or exists (select 1 from public.document_mvp_batch_leases l where l.owner_id=p_owner_id and l.expires_at>now()) then
    return jsonb_build_object('status','busy');
  end if;
  select d.id, d.source_etag, d.owner_id, d.company_id, co.name as company_name,
    d.file_name, d.external_drive_id, d.external_file_id, q.parser_profile,
    make_date(v.classified_year, v.classified_month, 1) as period
  into picked
  from public.document_mvp_historical_layouts q
  join public.documents d on d.id=q.document_id and d.source_etag=q.source_etag
  join public.companies co on co.id=d.company_id and co.owner_id=d.owner_id and co.is_active
  cross join lateral (
    select classified_year, classified_month from public.document_mvp_catalog c
    where c.id=d.id and c.priority='P1' and c.unit_bound and c.route <> 'period_conflict'
      and c.classified_year between 2000 and 2099 and c.classified_month between 1 and 12
    offset 0
  ) v
  where d.owner_id=p_owner_id and not d.is_deleted and d.provider='onedrive'
    and d.file_size between 1 and 8388608 and d.file_name ~* '\.xlsx$'
    and d.external_drive_id is not null and d.external_file_id is not null
    and not exists (select 1 from public.document_content_jobs j where j.document_id=d.id
      and j.source_etag=d.source_etag and j.attempts>=3)
    and (p_document_id is null or (d.id=p_document_id and d.source_etag=p_source_etag))
    and q.attempted_at is null and not exists (
      select 1 from public.document_mvp_text_results r where r.document_id=d.id
        and r.source_etag=d.source_etag and r.parser_version='kawana-12a3-historical-review-v1'
    )
  order by d.id limit 1 for update of q;
  if not found then return jsonb_build_object('status','empty'); end if;
  insert into public.document_mvp_batch_leases(owner_id,token,expires_at)
  values (p_owner_id,token,now()+interval '4 minutes')
  on conflict(owner_id) do update set token=excluded.token, expires_at=excluded.expires_at;
  update public.document_mvp_historical_layouts set lease_token=token, attempted_at=now()
    where document_id=picked.id and source_etag=picked.source_etag;
  return jsonb_build_object('status','ready','token',token,'document',to_jsonb(picked));
end $$;

create function public.document_mvp_complete_historical(
  p_owner_id uuid, p_token uuid, p_document_id uuid, p_source_etag text, p_execution_id text, p_result jsonb
) returns jsonb language plpgsql security invoker set search_path = '' as $$
declare picked record; facts jsonb; review jsonb; stored integer;
begin
  if p_execution_id is null or p_execution_id !~ '^[0-9]{1,30}$' or p_token is null then
    raise exception 'invalid_historical_execution';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('mvp-batch:' || p_owner_id::text,0));
  select d.company_id, c.name as company_name, v.classified_year, v.classified_month, q.source_sha256,
    to_char(make_date(v.classified_year,v.classified_month,1),'YYYY-MM') as period
  into picked
  from public.document_mvp_historical_layouts q
  join public.documents d on d.id=q.document_id and d.source_etag=q.source_etag
  join public.companies c on c.id=d.company_id and c.owner_id=d.owner_id and c.is_active
  join public.document_mvp_catalog v on v.id=d.id and v.unit_bound and v.priority='P1' and v.route <> 'period_conflict'
    and v.classified_year between 2000 and 2099 and v.classified_month between 1 and 12
  where q.document_id=p_document_id and q.source_etag=p_source_etag and q.lease_token=p_token
    and not d.is_deleted and d.owner_id=p_owner_id
  for share of d;
  if not found then raise exception 'invalid_historical_target'; end if;
  if exists (select 1 from public.document_mvp_text_results r where r.document_id=p_document_id
    and r.source_etag=p_source_etag and r.parser_version='kawana-12a3-historical-review-v1' and r.owner_id=p_owner_id) then
    return jsonb_build_object('status','already_processed','inserted',0);
  end if;
  if not exists (select 1 from public.document_mvp_batch_leases l
    where l.owner_id=p_owner_id and l.token=p_token and l.expires_at>now() for update) then
    raise exception 'invalid_historical_lease';
  end if;
  if jsonb_typeof(p_result) is distinct from 'object' or pg_column_size(p_result)>32768
    or p_result->>'documentId' is distinct from p_document_id::text
    or p_result->>'sourceEtag' is distinct from p_source_etag
    or p_result->>'sourceSha256' is distinct from picked.source_sha256
    or p_result->>'period' is distinct from picked.period
    or p_result->>'status' is distinct from 'needs_review'
    or p_result->'publishable' is distinct from 'false'::jsonb
    or p_result->>'parserVersion' is distinct from '12A.3' then
    raise exception 'invalid_historical_result';
  end if;
  facts := p_result->'verified'; review := p_result->'review';
  if jsonb_typeof(facts) is distinct from 'array' or jsonb_typeof(review) is distinct from 'array' then
    raise exception 'invalid_historical_evidence';
  end if;
  if jsonb_array_length(facts)>4 or jsonb_array_length(review) not between 1 and 4 or exists (
    select 1 from jsonb_array_elements(facts) f where not coalesce(
      f->>'metric' in ('expense','revenue','net_result') and f->>'currency'='BRL'
      and jsonb_typeof(f->'amountMinor')='string' and (f->>'amountMinor') ~ '^-?[0-9]{1,15}$'
      and (f->>'source') ~ '^.{1,120}![A-Z]{1,3}[1-9][0-9]{0,6}$' and jsonb_typeof(f->'checks')='array',false)
  ) or exists (
    select 1 from jsonb_array_elements(review) r where not coalesce(
      r->>'metric' in ('all','expense','revenue','net_result','cash_available') and length(r->>'reason') between 1 and 100
      and jsonb_typeof(r->'sources')='array',false)
  ) or exists (
    select item->>'metric' from jsonb_array_elements(facts || review) item group by 1 having count(*)>1
  ) then raise exception 'invalid_historical_evidence'; end if;
  insert into public.document_mvp_text_results(document_id,source_etag,parser_version,owner_id,company_id,period_year,period_month,evidence)
  values (p_document_id,p_source_etag,'kawana-12a3-historical-review-v1',p_owner_id,picked.company_id,
    picked.classified_year,picked.classified_month,jsonb_build_object(
      'state',case when jsonb_array_length(facts)>0 then 'candidate' else 'exception' end,
      'template','kawana_historical_review','unit',picked.company_name,'period_kind','monthly',
      'source_sha256',picked.source_sha256,'parser','12A.3','publishable',false,
      'execution_id',p_execution_id,'facts',facts,'review',review))
  on conflict (document_id,source_etag,parser_version) do nothing;
  get diagnostics stored = row_count;
  return jsonb_build_object('status','completed','inserted',stored,'candidates',stored*jsonb_array_length(facts));
end $$;

revoke all on function public.document_mvp_begin_historical(uuid,uuid,text),
  public.document_mvp_complete_historical(uuid,uuid,uuid,text,text,jsonb) from public,anon,authenticated;
grant execute on function public.document_mvp_begin_historical(uuid,uuid,text),
  public.document_mvp_complete_historical(uuid,uuid,uuid,text,text,jsonb) to service_role;
