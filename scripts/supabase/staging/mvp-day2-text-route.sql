-- Install only with Day 2 approval, together with mvp-day2-text-template.sql.
begin;
create table public.document_mvp_text_results (
 document_id uuid references public.documents(id) not null,
 source_etag text not null,
 parser_version text not null,
 owner_id uuid not null,
 company_id uuid not null,
 period_year integer,
 period_month integer,
 evidence jsonb not null check (evidence->>'state' in ('candidate','requires_original','exception')),
 processed_at timestamptz not null default now(),
 primary key(document_id,source_etag,parser_version)
);
alter table public.document_mvp_text_results enable row level security;
revoke all on public.document_mvp_text_results from public,anon,authenticated;
grant select on public.document_mvp_text_results to authenticated;
grant select,insert on public.document_mvp_text_results to service_role;
create policy mvp_text_results_owner on public.document_mvp_text_results for select to authenticated
 using (owner_id=(select auth.uid()) and exists (
   select 1 from public.documents d where d.id=document_id
     and d.owner_id=document_mvp_text_results.owner_id and not d.is_deleted
     and d.company_id=document_mvp_text_results.company_id
     and d.source_etag=document_mvp_text_results.source_etag
     and d.metadata->'text_ingestion'->>'source_etag'=d.source_etag
 ));

create function public.document_mvp_process_text(
 p_owner_id uuid,p_limit integer default 10,p_document_ids uuid[] default null
) returns jsonb language plpgsql security invoker set search_path='' as $$
declare result jsonb;
begin
 if p_owner_id is null or p_limit is null or p_limit not between 1 and 10
    or (p_document_ids is not null and cardinality(p_document_ids) not between 1 and 10) then
  raise exception 'invalid_text_batch';
 end if;
 if not pg_try_advisory_xact_lock(hashtextextended('mvp-batch:'||p_owner_id::text,0))
    or exists(select 1 from public.document_mvp_batch_leases l where l.owner_id=p_owner_id and l.expires_at>now()) then
  return jsonb_build_object('status','busy');
 end if;
 with selected as materialized (
   select d.id,d.source_etag,d.owner_id,d.company_id,v.classified_year,v.classified_month,v.unit,d.extracted_text,
     lower(substring(d.file_name from '[.]([[:alpha:]]+)$')) as extension
   from public.documents d
   cross join lateral (
     -- Resolve the classification only for this document, since the view also joins the folder catalog.
     select c.classified_year,c.classified_month,c.unit
     from public.document_mvp_catalog c
     where c.id=d.id and c.priority='P1' and c.route='reuse_text' and c.unit_bound
     offset 0
   ) v
   where d.owner_id=p_owner_id and d.provider='onedrive' and not d.is_deleted and d.processing_status='completed'
     and (p_document_ids is null or d.id=any(p_document_ids))
     and d.metadata->'text_ingestion'->>'source_etag'=d.source_etag
     and not exists(select 1 from public.document_mvp_text_results r
       where r.document_id=d.id and r.source_etag=d.source_etag and r.parser_version='mvp-text-v1')
   order by d.id for share of d skip locked limit p_limit
 ), inserted as (
   insert into public.document_mvp_text_results(document_id,source_etag,parser_version,owner_id,company_id,period_year,period_month,evidence)
   select id,source_etag,'mvp-text-v1',owner_id,company_id,classified_year,classified_month,
     public.document_mvp_evaluate_text(extracted_text,extension,unit,classified_year,classified_month)
   from selected on conflict(document_id,source_etag,parser_version) do nothing
   returning evidence
 )
 select jsonb_build_object('status','completed','processed',count(*),
   'candidates',count(*) filter(where evidence->>'state'='candidate'),
   'requires_original',count(*) filter(where evidence->>'state'='requires_original'),
   'exceptions',count(*) filter(where evidence->>'state'='exception'))
 into result from inserted;
 return result;
end $$;
revoke all on function public.document_mvp_process_text(uuid,integer,uuid[]) from public,anon,authenticated;
grant execute on function public.document_mvp_process_text(uuid,integer,uuid[]) to service_role;
commit;
