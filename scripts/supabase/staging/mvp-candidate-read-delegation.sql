-- Apply only after explicit authorization. Installation grants no company access.
begin;

create table financial_private.mvp_candidate_read_grants (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id),
  delegate_id uuid not null references auth.users(id),
  membership_created_at timestamptz not null,
  granted_by uuid not null references auth.users(id),
  granted_at timestamptz not null default now(),
  revoked_by uuid references auth.users(id),
  revoked_at timestamptz,
  check (delegate_id <> granted_by),
  check ((revoked_at is null) = (revoked_by is null))
);

create unique index mvp_candidate_read_single_active
  on financial_private.mvp_candidate_read_grants(company_id, delegate_id)
  where revoked_at is null;

alter table financial_private.mvp_candidate_read_grants enable row level security;
revoke all on financial_private.mvp_candidate_read_grants from public, anon, authenticated, service_role;

create function public.document_mvp_manage_candidate_reader(
  p_company_id uuid, p_delegate_id uuid, p_grant boolean
) returns boolean language plpgsql security definer set search_path='' as $$
declare
  actor uuid := auth.uid();
  membership_at timestamptz;
begin
  if actor is null or p_delegate_id is null or p_delegate_id=actor or p_grant is null then
    raise exception using errcode='22023', message='Escopo de leitura inválido';
  end if;
  perform 1 from public.companies c where c.id=p_company_id and c.owner_id=actor
    and (c.is_active or not p_grant) for share;
  if not found then
    raise exception using errcode='42501', message='Somente o proprietário da unidade pode conceder leitura';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
    'mvp-candidate-reader:'||p_company_id::text||':'||p_delegate_id::text,0));
  if p_grant then
    select m.created_at into membership_at from public.company_members m
    where m.company_id=p_company_id and m.user_id=p_delegate_id
      and m.role in ('admin','reviewer','viewer') for share;
    if not found then raise exception using errcode='42501', message='Conta sem vínculo ativo nesta unidade'; end if;
  end if;
  update financial_private.mvp_candidate_read_grants
    set revoked_at=now(),revoked_by=actor
    where company_id=p_company_id and delegate_id=p_delegate_id and revoked_at is null
      and (not p_grant or granted_by is distinct from actor or membership_created_at is distinct from membership_at);
  if p_grant then
    insert into financial_private.mvp_candidate_read_grants(company_id,delegate_id,membership_created_at,granted_by)
    values(p_company_id,p_delegate_id,membership_at,actor)
    on conflict(company_id,delegate_id) where revoked_at is null do nothing;
  end if;
  return p_grant;
end
$$;

create function public.document_mvp_can_read_candidates(p_company_id uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select exists(
    select 1 from public.companies c where c.id=p_company_id and c.is_active
      and (c.owner_id=(select auth.uid()) or exists (
        select 1 from financial_private.mvp_candidate_read_grants g join public.company_members m
          on m.company_id=g.company_id and m.user_id=g.delegate_id and m.created_at=g.membership_created_at
        where g.company_id=c.id and g.delegate_id=(select auth.uid()) and g.granted_by=c.owner_id
          and g.revoked_at is null and m.role in ('admin','reviewer','viewer')
      ))
  );
$$;

create function public.document_mvp_list_delegated_candidates(
  p_company_id uuid, p_historical boolean, p_year integer default null, p_month integer default null,
  p_offset integer default 0
) returns table(document_id uuid, period_year integer, period_month integer, evidence jsonb, documents jsonb)
language plpgsql stable security definer set search_path='' as $$
begin
  if not public.document_mvp_can_read_candidates(p_company_id) then
    raise exception using errcode='42501', message='Leitura de candidatos não concedida para esta unidade';
  end if;
  if p_historical is null or p_offset is null or p_offset<0
    or (p_year is not null and p_year not between 1900 and 2099)
    or (p_month is not null and p_month not between 1 and 12) then
    raise exception using errcode='22023', message='Filtro de candidatos inválido';
  end if;
  return query
  select r.document_id,r.period_year,r.period_month,
    jsonb_build_object('unit',r.evidence->'unit','period_kind',r.evidence->'period_kind',
      'facts',r.evidence->'facts','review',r.evidence->'review'),
    jsonb_build_object('file_name',d.file_name)
  from public.document_mvp_text_results r
  join public.companies c on c.id=r.company_id and c.owner_id=r.owner_id and c.is_active
  join public.documents d on d.id=r.document_id and d.owner_id=r.owner_id and d.company_id=r.company_id
    and not d.is_deleted and d.source_etag=r.source_etag
  where r.company_id=p_company_id and r.evidence->>'state'='candidate'
    and ((p_historical and r.parser_version='kawana-12a3-historical-review-v1')
      or (not p_historical and r.parser_version<>'kawana-12a3-historical-review-v1'
        and d.metadata->'text_ingestion'->>'source_etag'=r.source_etag))
    and (p_year is null or r.period_year=p_year)
    and (p_month is null or r.period_month=p_month)
  order by r.period_year desc nulls last,r.period_month desc nulls last,
    r.document_id,r.parser_version
  limit 100 offset p_offset;
end
$$;

revoke all on function public.document_mvp_manage_candidate_reader(uuid,uuid,boolean) from public,anon,authenticated,service_role;
revoke all on function public.document_mvp_can_read_candidates(uuid) from public,anon,authenticated,service_role;
revoke all on function public.document_mvp_list_delegated_candidates(uuid,boolean,integer,integer,integer) from public,anon,authenticated,service_role;
grant execute on function public.document_mvp_manage_candidate_reader(uuid,uuid,boolean) to authenticated;
grant execute on function public.document_mvp_can_read_candidates(uuid) to authenticated;
grant execute on function public.document_mvp_list_delegated_candidates(uuid,boolean,integer,integer,integer) to authenticated;

commit;
