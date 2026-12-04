-- Staging candidate. Installation and each production operation require approval.
begin;
alter table public.financial_extracted_rows add column supersedes_fact_id uuid
  unique references public.financial_extracted_rows(id);
create unique index financial_extracted_rows_original_identity_uidx
  on public.financial_extracted_rows(document_id, source_etag, sheet_name, source_row, metric)
  where supersedes_fact_id is null;
-- Preserve the deployed legacy RPC and change only its conflict arbiter.
do $patch$
declare
  definition text := pg_catalog.pg_get_functiondef(
    'public.finance_complete_document(uuid,uuid,text,text,jsonb,text,text)'::regprocedure);
  arbiter constant text := 'ON CONFLICT (document_id, source_etag, sheet_name, source_row, metric)';
begin
  if (length(definition) - length(replace(definition, arbiter, ''))) <> length(arbiter) then
    raise exception 'Unexpected legacy conflict arbiter';
  end if;
  execute replace(definition, arbiter, arbiter || ' WHERE supersedes_fact_id IS NULL');
end
$patch$;
alter table public.financial_extracted_rows
  drop constraint financial_extracted_rows_document_id_source_etag_sheet_name_key;

create table financial_private.kawana_12a3_approved_manifests (
  company_id uuid not null,
  document_id uuid not null,
  source_etag text not null,
  period_month date not null,
  manifest_sha256 bytea not null check (octet_length(manifest_sha256) = 32),
  primary key (company_id, period_month)
);
revoke all on financial_private.kawana_12a3_approved_manifests from public, anon, authenticated;
alter table financial_private.kawana_12a3_approved_manifests enable row level security;

create function public.finance_supersede_kawana_12a3(
  p_company_id uuid, p_document_id uuid, p_etag text, p_month date,
  p_rows jsonb, p_reason text
) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  doc public.documents%rowtype;
  old_fact public.financial_extracted_rows%rowtype;
  replacement public.financial_extracted_rows%rowtype;
  item record;
  metric_column text;
  expected_sheet text;
  expected_cell text;
  expected_old_cell text;
  expected_key text;
  audit_reason text;
  result jsonb := '{}'::jsonb;
  inserted integer := 0;
begin
  if actor is null or p_company_id is null or p_document_id is null
     or coalesce(length(p_etag), 0) not between 1 and 512
     or p_month is null or p_month not between date '2026-01-01' and date '2026-08-01'
     or extract(day from p_month) <> 1
     or coalesce(length(btrim(p_reason)), 0) not between 8 and 400
     or jsonb_typeof(p_rows) is distinct from 'array' then
    raise exception 'Manifesto 12A.3 invalido';
  end if;
  if jsonb_array_length(p_rows) <> 4 or octet_length(p_rows::text) > 12000 or not exists (
    select 1 from public.companies c
    where c.id = p_company_id and c.owner_id = actor and c.is_active and c.name = 'Kawana'
  ) then raise exception 'Escopo 12A.3 invalido'; end if;

  if not exists (
    select 1 from financial_private.kawana_12a3_approved_manifests m
    where m.company_id = p_company_id and m.document_id = p_document_id
      and m.source_etag = p_etag and m.period_month = p_month
      and m.manifest_sha256 = pg_catalog.sha256(pg_catalog.convert_to((
        select jsonb_agg(r.value order by r.value->>'metric')
        from jsonb_array_elements(p_rows) r(value)
      )::text,'UTF8'))
  ) then raise exception 'Manifesto ainda nao autorizado'; end if;

  if (select array_agg(i.metric order by i.metric)
      from jsonb_to_recordset(p_rows) i(metric text))
     is distinct from array['cash_available','expense','net_result','revenue']::text[]
     or exists (
       select 1 from jsonb_to_recordset(p_rows) i(
         old_id uuid, expected_revision integer, old_amount numeric, new_amount numeric)
       where i.old_id is null or i.expected_revision is null or i.expected_revision < 0
         or i.old_amount is null or i.new_amount is null
         or i.new_amount <> round(i.new_amount,2)
     )
     or (select sum(case when metric = 'revenue' then new_amount else -new_amount end)
         from jsonb_to_recordset(p_rows) i(metric text,new_amount numeric)
         where metric <> 'cash_available') <> 0 then
    raise exception 'Metricas ou valores 12A.3 invalidos';
  end if;

  -- Same competence lock as the publication RPC.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_company_id::text || ':' || p_month::text, 0));
  select d.* into doc from public.documents d where d.id = p_document_id for share;
  if not found or doc.is_deleted or doc.owner_id is distinct from actor
     or doc.company_id is distinct from p_company_id or doc.source_etag is distinct from p_etag
     or doc.period_year is distinct from 2026
     or doc.period_month is distinct from extract(month from p_month)::integer
     or doc.file_name is distinct from
        to_char(p_month,'MM.YYYY') || ' Relatório Gerencial Kawana.xlsx' then
    raise exception 'Documento ou ETag mudou';
  end if;

  metric_column := chr(66 + extract(month from p_month)::integer);
  for item in select * from jsonb_to_recordset(p_rows) i(
    old_id uuid, expected_revision integer, metric text,
    old_amount numeric, old_cell text, new_amount numeric, new_cell text
  ) order by old_id
  loop
    expected_sheet := case when item.metric = 'cash_available' then 'RESUMO KWM'
                           else 'RECEITAS X DESPESAS KWN' end;
    expected_old_cell := case item.metric
      when 'cash_available' then 'B10'
      when 'expense' then 'B8'
      when 'net_result' then 'B6'
      when 'revenue' then case when p_month < date '2026-06-01' then 'B23' else 'B24' end
    end;
    expected_cell := case when item.metric = 'cash_available' then 'B10'
                          else metric_column || substring(expected_old_cell from 2) end;
    if item.old_cell is distinct from expected_old_cell or item.new_cell is distinct from expected_cell
       or (item.metric <> 'net_result' and item.new_amount < 0)
       or ((item.metric = 'cash_available' or p_month = date '2026-01-01')
           and item.new_amount <> item.old_amount)
       or (item.metric <> 'cash_available' and p_month > date '2026-01-01'
           and item.new_amount = item.old_amount) then
      raise exception 'Divergencia no manifesto 24083';
    end if;

    select f.* into old_fact from public.financial_extracted_rows f where f.id = item.old_id for update;
    if not found or old_fact.document_id is distinct from doc.id
       or old_fact.owner_id is distinct from actor or old_fact.company_id is distinct from p_company_id
       or old_fact.source_etag is distinct from p_etag or old_fact.period_month is distinct from p_month
       or old_fact.contract_version is distinct from 2 or old_fact.currency is distinct from 'BRL'
       or old_fact.metric is distinct from item.metric or old_fact.amount is distinct from item.old_amount
       or old_fact.sheet_name is distinct from expected_sheet or old_fact.source_cell is distinct from expected_old_cell
       or old_fact.source_row is distinct from substring(expected_old_cell from 2)::integer then
      raise exception 'Fato anterior diverge do manifesto';
    end if;

    if item.metric = 'cash_available' then
      if old_fact.review_revision < item.expected_revision
         or (old_fact.review_status = 'pending_review' and old_fact.review_revision <> item.expected_revision)
         or old_fact.review_status not in ('pending_review','approved') then
        raise exception 'Saldo preservado mudou';
      end if;
      result := result || jsonb_build_object(item.metric, old_fact.id);
      continue;
    end if;

    expected_key := concat_ws(':', doc.id, p_etag, expected_sheet, expected_cell, item.metric, to_char(p_month,'YYYY-MM'));
    select f.* into replacement from public.financial_extracted_rows f
    where f.document_id = doc.id and f.source_etag = p_etag and f.logical_key = expected_key for share;
    if found then
      audit_reason := '12A.3/24083 → ' || replacement.id || ' | ' || btrim(p_reason);
      if replacement.supersedes_fact_id is distinct from old_fact.id
         or replacement.owner_id is distinct from actor or replacement.company_id is distinct from p_company_id
         or replacement.period_month is distinct from p_month or replacement.metric is distinct from item.metric
         or replacement.amount is distinct from item.new_amount or replacement.source_cell is distinct from expected_cell
         or replacement.sheet_name is distinct from expected_sheet or replacement.source_row is distinct from substring(expected_cell from 2)::integer
         or replacement.contract_version is distinct from 2 or replacement.currency is distinct from 'BRL'
         or old_fact.review_status is distinct from 'rejected' or old_fact.review_revision is distinct from item.expected_revision+1
         or not exists (select 1 from public.financial_review_audit a where a.extraction_row_id = old_fact.id
                         and a.actor_id = actor and a.event_type = 'reject' and a.reason = audit_reason) then
        raise exception 'Substituicao existente diverge do manifesto';
      end if;
    else
      if old_fact.review_status is distinct from 'pending_review'
         or old_fact.review_revision is distinct from item.expected_revision
         or exists (select 1 from public.financial_monthly_metrics_published p
                    where p.company_id = p_company_id and p.period_month = p_month) then
        raise exception 'Revisao ou publicacao impede substituicao';
      end if;
      insert into public.financial_extracted_rows (
        owner_id, document_id, source_etag, company_id, source_company_name, period_month,
        metric, amount, currency, sheet_name, source_row, source_cell, logical_key, contract_version, review_status,
        supersedes_fact_id
      ) values (
        actor, doc.id, p_etag, p_company_id, old_fact.source_company_name, p_month,
        item.metric, item.new_amount, 'BRL', expected_sheet, substring(expected_cell from 2)::integer,
        expected_cell, expected_key, 2, 'pending_review', old_fact.id
      ) returning * into replacement;
      audit_reason := '12A.3/24083 → ' || replacement.id || ' | ' || btrim(p_reason);
      if (public.finance_review_decide(old_fact.id, 'reject', audit_reason, item.expected_revision)->>'success')
          is distinct from 'true' then raise exception 'Rejeicao auditada falhou'; end if;
      inserted := inserted + 1;
    end if;
    result := result || jsonb_build_object(item.metric, replacement.id);
  end loop;

  if inserted not in (0,3) then raise exception 'Supersessao parcial'; end if;
  return jsonb_build_object('inserted', inserted, 'fact_ids', result);
end;
$$;
revoke all on function public.finance_supersede_kawana_12a3(uuid,uuid,text,date,jsonb,text) from public, anon, authenticated;
grant execute on function public.finance_supersede_kawana_12a3(uuid,uuid,text,date,jsonb,text) to authenticated;
commit;
