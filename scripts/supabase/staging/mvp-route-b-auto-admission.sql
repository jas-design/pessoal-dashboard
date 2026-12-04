-- Apply transactionally. Keep the existing claim and completion contracts.
alter function public.document_mvp_begin_historical(uuid,uuid,text)
  rename to document_mvp_claim_admitted_historical;

grant insert (document_id, source_etag, source_sha256, parser_profile)
  on public.document_mvp_historical_layouts to service_role;

create function public.document_mvp_begin_historical(
  p_owner_id uuid, p_document_id uuid default null, p_source_etag text default null
) returns jsonb language plpgsql security invoker set search_path = '' as $$
declare outcome jsonb; admitted_id uuid; admitted_etag text;
begin
  outcome := public.document_mvp_claim_admitted_historical(p_owner_id,p_document_id,p_source_etag);
  if outcome->>'status' <> 'empty' or p_document_id is not null then return outcome; end if;

  -- The existing claim has acquired the same transaction lock used by Route A.
  with compatible as materialized (
    select d.id,d.source_etag,d.metadata->'text_ingestion'->>'sha256' as sha256
    from public.documents d
    join public.companies co on co.id=d.company_id and co.owner_id=d.owner_id and co.is_active
    -- Authenticated users can edit document metadata. Require the service-only 13C job as provenance.
    join public.document_content_jobs j on j.document_id=d.id and j.owner_id=d.owner_id and j.source_etag=d.source_etag
      and j.status='extracted' and j.kind='xlsx' and j.attempts<3
      and j.execution_id=d.metadata->'text_ingestion'->>'execution_id'
    cross join lateral (
      select array_agg(label) as names,count(*)=count(distinct label) as unique_names
      from (
        select lower(regexp_replace(btrim(s),'[[:space:]]+',' ','g')) as label
        from jsonb_array_elements_text(case
          when jsonb_typeof(d.metadata->'text_ingestion'->'sheets')='array'
          then d.metadata->'text_ingestion'->'sheets' else '[]'::jsonb end) s
      ) normalized
    ) layout
    where d.owner_id=p_owner_id and not d.is_deleted and d.provider='onedrive'
      and d.file_size between 1 and 8388608 and d.file_name ~* '\.xlsx$'
      and d.external_drive_id is not null and d.external_file_id is not null and nullif(d.source_etag,'') is not null
      and d.metadata->'text_ingestion'->>'source_etag'=d.source_etag
      and d.metadata->'text_ingestion'->>'external_file_id'=d.external_file_id
      and d.metadata->'text_ingestion'->>'status'='extracted'
      and d.metadata->'text_ingestion'->>'version'='13c-v1'
      and d.metadata->'text_ingestion'->>'sha256' ~ '^[0-9a-f]{64}$'
      and layout.unique_names
      and layout.names @> array['resumo kwm','receitas x despesas kwn','receitas kwn','despesas kwn']
      and not exists (select 1 from public.document_mvp_historical_layouts q where q.document_id=d.id and q.source_etag=d.source_etag)
      and not exists (select 1 from public.document_mvp_text_results r where r.document_id=d.id and r.source_etag=d.source_etag
        and r.parser_version='kawana-12a3-historical-review-v1')
      and not exists (select 1 from public.financial_extracted_rows f where f.document_id=d.id)
      and exists (
        select 1 from public.document_mvp_catalog c where c.id=d.id and c.priority='P1' and c.unit_bound
          and c.route not in ('period_conflict','financial') and c.classified_year between 2000 and 2099
          and c.classified_year<extract(year from current_date) and c.classified_month between 1 and 12
          and layout.names <@ array['capa','capa relatório2','resumo kwm','fluxo de caixa '||c.classified_year,
            'ativo x passivo kwn','ativos kwn','passivo kwn','receitas x despesas kwn','receitas kwn','despesas kwn',
            'itaú kawana','bradesco invest fácil kawana','bradesco kawana','caixa kawana']
      )
    order by d.id limit 1 for share of d
  )
  insert into public.document_mvp_historical_layouts (document_id,source_etag,source_sha256,parser_profile)
  select id,source_etag,sha256,'kawana-management-report' from compatible
  on conflict (document_id,source_etag) do nothing
  returning document_id,source_etag into admitted_id,admitted_etag;
  if not found then return outcome; end if;
  return public.document_mvp_claim_admitted_historical(p_owner_id,admitted_id,admitted_etag);
end $$;

revoke all on function public.document_mvp_begin_historical(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.document_mvp_begin_historical(uuid,uuid,text) to service_role;
