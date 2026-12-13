-- Render the two marked inputs in a private copy. Execute only after batch authorization.
begin;
create temporary table fsc_targets on commit drop as
select * from jsonb_to_recordset($targets$[]$targets$::jsonb) as t(
  document_id uuid, owner_id uuid, company_id uuid, source_etag text,
  period_year int, period_month int, fact_sha256 text
);

do $$
declare owner uuid;
begin
  if (select count(*) from fsc_targets) <> 10 or
     (select count(distinct document_id) from fsc_targets) <> 10 or
     (select count(distinct (period_year,period_month)) from fsc_targets) <> 10 or
     (select count(distinct owner_id) from fsc_targets) <> 1 or
     (select count(distinct company_id) from fsc_targets) <> 1 then
    raise exception 'fsc_backfill_target_scope';
  end if;
  select owner_id into owner from fsc_targets limit 1;
  if not pg_try_advisory_xact_lock(hashtextextended('mvp-batch:'||owner::text,0)) or
    exists(select 1 from public.document_mvp_batch_leases where owner_id=owner and expires_at>now()) then
    raise exception 'fsc_backfill_busy';
  end if;
end $$;

create temporary table fsc_verified on commit drop as
with sources as materialized (
  select t.*, d.extracted_text as p_text, t.period_year as p_year, t.period_month as p_month
  from fsc_targets t
  join public.documents d on d.id=t.document_id and d.owner_id=t.owner_id
    and d.company_id=t.company_id and d.source_etag=t.source_etag
  join public.document_mvp_catalog c on c.id=d.id and c.owner_id=d.owner_id
  where c.unit='FSC Consolidado' and c.unit_bound and c.priority in ('P1','P2') and c.route='reuse_text'
    and c.classified_year=t.period_year and c.classified_month=t.period_month
    and d.provider='onedrive' and not d.is_deleted and d.processing_status='completed'
    and d.file_name ilike '%.pdf' and d.source_etag=d.metadata->'text_ingestion'->>'source_etag'
    and exists (
      select 1 from public.document_mvp_text_results r
      where r.document_id=t.document_id and r.owner_id=t.owner_id and r.company_id=t.company_id
        and r.source_etag=t.source_etag and r.period_year=t.period_year and r.period_month=t.period_month
        and r.evidence->>'state'='candidate' and jsonb_array_length(r.evidence->'facts')=2
        and not exists(select 1 from jsonb_array_elements(r.evidence->'facts') f
          where f->>'metric' is distinct from 'net_worth')
    )
  for share of d
)
select s.document_id,s.source_etag,s.owner_id,s.company_id,s.period_year,s.period_month,
  jsonb_build_object('state','candidate','unit','FSC Consolidado','period_kind','position','facts',g.facts) evidence
from sources s
cross join lateral (
  /* BEGIN EVALUATOR */ select '[]'::jsonb /* END EVALUATOR */
) e(facts)
cross join lateral (
  select jsonb_agg(fact order by fact->>'currency') facts
  from jsonb_array_elements(e.facts) j(fact)
  where fact->>'metric'='consolidated_wealth' and fact->>'period_kind'='position'
    and (fact->>'year')::int=s.period_year and (fact->>'month')::int=s.period_month
    and jsonb_typeof(fact->'amount')='number' and (fact->>'display_unit')::numeric > 0
    and (fact->>'line')::int > 0
  having array_agg(fact->>'currency' order by fact->>'currency')=array['BRL','USD']::text[]
) g
where encode(sha256(convert_to(g.facts::text,'UTF8')),'hex')=s.fact_sha256;

do $$
begin
  if (select count(*) from fsc_verified) <> 10 then
    raise exception 'fsc_backfill_source_or_evidence_changed';
  end if;
  if exists (
    select 1 from fsc_verified t
    join public.document_mvp_text_results r on r.company_id=t.company_id and r.owner_id=t.owner_id
      and r.period_year=t.period_year and r.period_month=t.period_month
    join public.documents d on d.id=r.document_id and d.source_etag=r.source_etag and not d.is_deleted
    cross join lateral jsonb_array_elements(r.evidence->'facts') f
    where r.evidence->>'state'='candidate' and f->>'metric'='consolidated_wealth'
      and not (r.document_id=t.document_id and r.source_etag=t.source_etag
        and r.parser_version='mvp-fsc-consolidated-wealth-v1')
  ) then raise exception 'fsc_backfill_duplicate_period'; end if;
end $$;

with inserted as (
  insert into public.document_mvp_text_results(document_id,source_etag,parser_version,owner_id,company_id,period_year,period_month,evidence)
  select document_id,source_etag,'mvp-fsc-consolidated-wealth-v1',owner_id,company_id,period_year,period_month,evidence
  from fsc_verified on conflict(document_id,source_etag,parser_version) do nothing returning document_id
)
select count(*)::int as inserted_documents from inserted;

do $$
begin
  if (select count(*) from fsc_verified t join public.document_mvp_text_results r on
    (r.document_id,r.source_etag,r.owner_id,r.company_id,r.period_year,r.period_month,r.evidence)=
    (t.document_id,t.source_etag,t.owner_id,t.company_id,t.period_year,t.period_month,t.evidence)
    where r.parser_version='mvp-fsc-consolidated-wealth-v1') <> 10 then
    raise exception 'fsc_backfill_postcondition';
  end if;
end $$;
commit;
