-- Installation rollback only, before any supersession is committed.
begin;
lock table public.financial_extracted_rows in access exclusive mode;
do $guard$
begin
  if exists (select 1 from public.financial_extracted_rows where supersedes_fact_id is not null) then
    raise exception 'Supersessao registrada: preserve o historico e bloqueie novas chamadas';
  end if;
end
$guard$;
drop function public.finance_supersede_kawana_12a3(uuid,uuid,text,date,jsonb,text);
drop table financial_private.kawana_12a3_approved_manifests;
do $patch$
declare
  definition text := pg_catalog.pg_get_functiondef(
    'public.finance_complete_document(uuid,uuid,text,text,jsonb,text,text)'::regprocedure);
  arbiter constant text := 'ON CONFLICT (document_id, source_etag, sheet_name, source_row, metric)';
  predicate constant text := ' WHERE supersedes_fact_id IS NULL';
begin
  if (length(definition) - length(replace(definition, arbiter || predicate, '')))
      <> length(arbiter || predicate) then raise exception 'Unexpected legacy conflict arbiter'; end if;
  execute replace(definition, arbiter || predicate, arbiter);
end
$patch$;
alter table public.financial_extracted_rows
  add constraint financial_extracted_rows_document_id_source_etag_sheet_name_key
  unique (document_id, source_etag, sheet_name, source_row, metric);
drop index public.financial_extracted_rows_original_identity_uidx;
alter table public.financial_extracted_rows drop column supersedes_fact_id;
commit;
