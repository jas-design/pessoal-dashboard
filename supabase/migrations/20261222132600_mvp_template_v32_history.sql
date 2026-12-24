-- Specialized V3.2 history recovery from already-ingested OneDrive evidence.
-- Review-only: no RLS, originals, permissions, or official metrics are changed.
create function public.document_mvp_process_history_v32(
  p_owner_id uuid,
  p_limit integer default 10
) returns jsonb
language plpgsql
security invoker
set search_path = ''
as $function$
declare result jsonb;
begin
  if current_user <> 'service_role' then
    raise exception using errcode = '42501', message = 'history_v32_service_role_only';
  end if;
  if p_owner_id is null or p_limit is null or p_limit not between 1 and 10 then
    raise exception 'invalid_history_v32_batch';
  end if;
  if not pg_try_advisory_xact_lock(hashtextextended('mvp-batch:' || p_owner_id::text, 0))
    or exists (select 1 from public.document_mvp_batch_leases
      where owner_id = p_owner_id and expires_at > now()) then
    return jsonb_build_object('status', 'busy');
  end if;

  with
  julius_documents as materialized (
    select d.id, d.owner_id, d.company_id, d.source_etag, d.file_name, d.extracted_text,
      c.classified_year as year, c.classified_month as month,
      d.metadata->'text_ingestion'->>'sha256' as source_sha256,
      encode(sha256(convert_to(d.extracted_text, 'UTF8')), 'hex') as text_sha256
    from public.documents d
    join public.companies company on company.id = d.company_id and company.owner_id = d.owner_id
      and company.is_active and company.name = 'FSC PF'
    join public.document_mvp_catalog c on c.id = d.id and c.owner_id = d.owner_id
      and c.source_etag = d.source_etag and c.unit = 'FSC PF' and c.unit_bound
      and c.priority = 'P1' and c.route = 'reuse_text'
    where d.owner_id = p_owner_id and d.provider = 'onedrive' and not d.is_deleted
      and d.processing_status = 'completed'
      and d.source_etag = d.metadata->'text_ingestion'->>'source_etag'
      and octet_length(d.extracted_text) between 1 and 262144
      and c.classified_year between 2000 and 2099 and c.classified_month between 1 and 12
      and d.file_name ~* '^[0-9]{2}[.]20[0-9]{2} Relat[oó]rio Gerencial Julius Baer L?301674-2[.]pdf$'
      and not exists (select 1 from public.document_mvp_text_results r
        where r.document_id = d.id and r.source_etag = d.source_etag
          and r.parser_version = 'fsc-pf-julius-total-v1')
      and not exists (
        select 1 from public.document_mvp_text_results r
        cross join lateral jsonb_array_elements(coalesce(r.evidence->'facts', '[]'::jsonb)) f
        where r.owner_id = d.owner_id and r.company_id = d.company_id
          and r.period_year = c.classified_year and r.period_month = c.classified_month
          and r.evidence->>'state' = 'candidate'
          and f->>'metric' = 'investment_account_value' and f->>'currency' = 'BRL')
  ),
  julius_lines as materialized (
    select d.*, line_number, btrim(raw_line, chr(13) || chr(9) || ' ') as line
    from julius_documents d
    cross join lateral regexp_split_to_table(d.extracted_text, chr(10))
      with ordinality source(raw_line, line_number)
  ),
  julius_measured as materialized (
    select id, owner_id, company_id, source_etag, file_name, year, month,
      source_sha256, text_sha256,
      count(*) filter (where line = 'Portfólio (R$) Mês atual Mês anterior Ano 12m') as header_count,
      count(*) filter (where line ~ '^Saldo final bruto ([0-9]{1,3}(?:[.][0-9]{3})*|[0-9]+) ([0-9]{1,3}(?:[.][0-9]{3})*|[0-9]+)$') as portfolio_count,
      count(*) filter (where line ~ '^Demais ativos ([0-9]{1,3}(?:[.][0-9]{3})*|[0-9]+) Total geral ([0-9]{1,3}(?:[.][0-9]{3})*|[0-9]+)$') as total_count,
      min(line_number) filter (where line ~ '^Saldo final bruto ([0-9]{1,3}(?:[.][0-9]{3})*|[0-9]+) ([0-9]{1,3}(?:[.][0-9]{3})*|[0-9]+)$') as portfolio_line,
      min(line_number) filter (where line ~ '^Demais ativos ([0-9]{1,3}(?:[.][0-9]{3})*|[0-9]+) Total geral ([0-9]{1,3}(?:[.][0-9]{3})*|[0-9]+)$') as total_line,
      min(replace((regexp_match(line, '^Saldo final bruto ([0-9]{1,3}(?:[.][0-9]{3})*|[0-9]+) ([0-9]{1,3}(?:[.][0-9]{3})*|[0-9]+)$'))[1], '.', '')::numeric)
        filter (where line ~ '^Saldo final bruto ([0-9]{1,3}(?:[.][0-9]{3})*|[0-9]+) ([0-9]{1,3}(?:[.][0-9]{3})*|[0-9]+)$') as portfolio_amount,
      min(replace((regexp_match(line, '^Demais ativos ([0-9]{1,3}(?:[.][0-9]{3})*|[0-9]+) Total geral ([0-9]{1,3}(?:[.][0-9]{3})*|[0-9]+)$'))[1], '.', '')::numeric)
        filter (where line ~ '^Demais ativos ([0-9]{1,3}(?:[.][0-9]{3})*|[0-9]+) Total geral ([0-9]{1,3}(?:[.][0-9]{3})*|[0-9]+)$') as other_assets,
      min(replace((regexp_match(line, '^Demais ativos ([0-9]{1,3}(?:[.][0-9]{3})*|[0-9]+) Total geral ([0-9]{1,3}(?:[.][0-9]{3})*|[0-9]+)$'))[2], '.', '')::numeric)
        filter (where line ~ '^Demais ativos ([0-9]{1,3}(?:[.][0-9]{3})*|[0-9]+) Total geral ([0-9]{1,3}(?:[.][0-9]{3})*|[0-9]+)$') as total_assets
    from julius_lines
    group by id, owner_id, company_id, source_etag, file_name, year, month,
      source_sha256, text_sha256
  ),
  julius_ready as materialized (
    select id, source_etag, owner_id, company_id, year, month,
      'fsc-pf-julius-total-v1'::text as parser_version, 1 as family_rank,
      jsonb_strip_nulls(jsonb_build_object(
        'state', 'candidate', 'publishable', false, 'template_version', 'v3.2',
        'profile', 'personal_investments', 'unit', 'FSC PF',
        'family', 'julius_baer_total_assets', 'period_kind', 'position',
        'source_etag', source_etag,
        'source_sha256', case when source_sha256 ~ '^[0-9a-f]{64}$' then source_sha256 end,
        'text_sha256', text_sha256,
        'facts', jsonb_build_array(jsonb_build_object(
          'metric', 'investment_account_value', 'currency', 'BRL', 'amount', total_assets,
          'year', year, 'month', month, 'period_kind', 'position', 'line', total_line,
          'checks', jsonb_build_array('portfolio_header_explicit_brl',
            'portfolio_plus_other_assets_equals_total_general', 'single_value_per_label'))),
        'reconciliation', jsonb_build_object('portfolio_amount', portfolio_amount,
          'other_assets', other_assets, 'total_general', total_assets,
          'portfolio_line', portfolio_line, 'total_line', total_line))) as evidence
    from julius_measured
    where header_count = 1 and portfolio_count = 1 and total_count = 1
      and portfolio_amount >= 0 and other_assets >= 0 and total_assets > 0
      and portfolio_amount + other_assets = total_assets
  ),
  fsc_documents as materialized (
    select d.id, d.owner_id, d.company_id, d.source_etag, d.file_name, d.extracted_text,
      c.classified_year as year, c.classified_month as month,
      d.metadata->'text_ingestion'->>'sha256' as source_sha256
    from public.documents d
    join public.companies company on company.id = d.company_id and company.owner_id = d.owner_id
      and company.is_active and company.name = 'FSC Consolidado'
    join public.document_mvp_catalog c on c.id = d.id and c.owner_id = d.owner_id
      and c.source_etag = d.source_etag and c.unit = 'FSC Consolidado' and c.unit_bound
      and c.priority = 'P1' and c.route = 'reuse_text'
    where d.owner_id = p_owner_id and d.provider = 'onedrive' and not d.is_deleted
      and d.processing_status = 'completed'
      and d.source_etag = d.metadata->'text_ingestion'->>'source_etag'
      and d.metadata->'text_ingestion'->>'kind' = 'ocr'
      and d.metadata->'text_ingestion'->>'version' = '13c-v1'
      and d.metadata->'text_ingestion'->>'sha256' ~ '^[0-9a-f]{64}$'
      and c.classified_year between 2000 and 2099 and c.classified_month between 1 and 12
      and d.file_name = to_char(make_date(c.classified_year, c.classified_month, 1), 'MM.YYYY') || ' Relatório Consolidado FSC.pdf'
      and not exists (select 1 from public.document_mvp_text_results r
        where r.document_id = d.id and r.source_etag = d.source_etag
          and r.parser_version = 'fsc-consolidated-ocr-v1')
      and not exists (
        select 1 from public.document_mvp_text_results r
        cross join lateral jsonb_array_elements(coalesce(r.evidence->'facts', '[]'::jsonb)) f
        where r.owner_id = d.owner_id and r.company_id = d.company_id
          and r.period_year = c.classified_year and r.period_month = c.classified_month
          and r.evidence->>'state' = 'candidate'
          and f->>'metric' in ('consolidated_wealth', 'net_worth')
          and f->>'currency' in ('BRL', 'USD'))
  ),
  fsc_words as materialized (
    select d.*, raw_number, raw_line::jsonb as word
    from fsc_documents d
    cross join lateral regexp_split_to_table(d.extracted_text, chr(10))
      with ordinality source(raw_line, raw_number)
    where raw_line ~ '^\{"at":'
  ),
  fsc_reconstructed as materialized (
    select id, owner_id, company_id, source_etag, file_name, year, month, source_sha256,
      (word->'at'->>'page')::int as page,
      word->'at'->>'block' as block_number, word->'at'->>'line' as source_line,
      min(raw_number) as line_number,
      string_agg(word->>'value', ' ' order by (word->'at'->>'word')::int) as line
    from fsc_words
    where word->'at'->>'page' ~ '^[0-9]+$' and word->'at'->>'word' ~ '^[0-9]+$'
    group by id, owner_id, company_id, source_etag, file_name, year, month, source_sha256,
      page, block_number, source_line
  ),
  fsc_lines as materialized (
    select *, row_number() over (partition by id order by page, line_number) as sequence
    from fsc_reconstructed
  ),
  fsc_pairs as materialized (
    select label.*, value.line as value_text, value.line_number as value_line
    from fsc_lines label join fsc_lines value
      on value.id = label.id and value.sequence = label.sequence + 1
  ),
  fsc_split as materialized (
    select id, owner_id, company_id, source_etag, file_name, year, month, source_sha256,
      'split'::text as layout,
      min(replace((regexp_match(value_text, '^([0-9]{1,3},[0-9]{2}) Mi$'))[1], ',', '.')::numeric)
        filter (where line = 'Patrimônio Consolidado Brasil (BRL)' and value_text ~ '^[0-9]{1,3},[0-9]{2} Mi$') as consolidated_brl,
      min(replace((regexp_match(value_text, '^([0-9]{1,3},[0-9]{2}) Mi$'))[1], ',', '.')::numeric)
        filter (where line = 'Patrimônio Consolidado OffShore (USD)' and value_text ~ '^[0-9]{1,3},[0-9]{2} Mi$') as consolidated_usd,
      min(replace((regexp_match(value_text, '^([0-9]{1,3},[0-9]{2}) Mi$'))[1], ',', '.')::numeric)
        filter (where line = 'Patrimônio Líquido Brasil (BRL)' and value_text ~ '^[0-9]{1,3},[0-9]{2} Mi$') as net_brl,
      min(replace((regexp_match(value_text, '^([0-9]{1,3},[0-9]{2}) Mi$'))[1], ',', '.')::numeric)
        filter (where line = 'Patrimônio Líquido OffShore (USD)' and value_text ~ '^[0-9]{1,3},[0-9]{2} Mi$') as net_usd,
      min(value_line) filter (where line = 'Patrimônio Consolidado Brasil (BRL)') as consolidated_brl_line,
      min(value_line) filter (where line = 'Patrimônio Consolidado OffShore (USD)') as consolidated_usd_line,
      min(value_line) filter (where line = 'Patrimônio Líquido Brasil (BRL)') as net_brl_line,
      min(value_line) filter (where line = 'Patrimônio Líquido OffShore (USD)') as net_usd_line,
      count(*) filter (where line = 'Patrimônio Consolidado Brasil (BRL)') as consolidated_brl_count,
      count(*) filter (where line = 'Patrimônio Consolidado OffShore (USD)') as consolidated_usd_count,
      count(*) filter (where line = 'Patrimônio Líquido Brasil (BRL)') as net_brl_count,
      count(*) filter (where line = 'Patrimônio Líquido OffShore (USD)') as net_usd_count
    from fsc_pairs group by id, owner_id, company_id, source_etag, file_name, year, month, source_sha256
  ),
  fsc_combined as materialized (
    select id, owner_id, company_id, source_etag, file_name, year, month, source_sha256,
      'combined'::text as layout,
      min(replace((regexp_match(value_text, '^([0-9]{1,3},[0-9]{2}) Mi ([0-9]{1,3},[0-9]{2}) Mi$'))[1], ',', '.')::numeric)
        filter (where line = 'Patrimônio Consolidado Brasil (BRL) Patrimônio Consolidado OffShore (USD)') as consolidated_brl,
      min(replace((regexp_match(value_text, '^([0-9]{1,3},[0-9]{2}) Mi ([0-9]{1,3},[0-9]{2}) Mi$'))[2], ',', '.')::numeric)
        filter (where line = 'Patrimônio Consolidado Brasil (BRL) Patrimônio Consolidado OffShore (USD)') as consolidated_usd,
      min(replace((regexp_match(value_text, '^([0-9]{1,3},[0-9]{2}) Mi ([0-9]{1,3},[0-9]{2}) Mi$'))[1], ',', '.')::numeric)
        filter (where line = 'Patrimônio Líquido Brasil (BRL) Patrimônio Líquido OffShore (USD)') as net_brl,
      min(replace((regexp_match(value_text, '^([0-9]{1,3},[0-9]{2}) Mi ([0-9]{1,3},[0-9]{2}) Mi$'))[2], ',', '.')::numeric)
        filter (where line = 'Patrimônio Líquido Brasil (BRL) Patrimônio Líquido OffShore (USD)') as net_usd,
      min(value_line) filter (where line = 'Patrimônio Consolidado Brasil (BRL) Patrimônio Consolidado OffShore (USD)') as consolidated_brl_line,
      min(value_line) filter (where line = 'Patrimônio Consolidado Brasil (BRL) Patrimônio Consolidado OffShore (USD)') as consolidated_usd_line,
      min(value_line) filter (where line = 'Patrimônio Líquido Brasil (BRL) Patrimônio Líquido OffShore (USD)') as net_brl_line,
      min(value_line) filter (where line = 'Patrimônio Líquido Brasil (BRL) Patrimônio Líquido OffShore (USD)') as net_usd_line,
      count(*) filter (where line = 'Patrimônio Consolidado Brasil (BRL) Patrimônio Consolidado OffShore (USD)'
        and value_text ~ '^[0-9]{1,3},[0-9]{2} Mi [0-9]{1,3},[0-9]{2} Mi$') as consolidated_brl_count,
      count(*) filter (where line = 'Patrimônio Consolidado Brasil (BRL) Patrimônio Consolidado OffShore (USD)'
        and value_text ~ '^[0-9]{1,3},[0-9]{2} Mi [0-9]{1,3},[0-9]{2} Mi$') as consolidated_usd_count,
      count(*) filter (where line = 'Patrimônio Líquido Brasil (BRL) Patrimônio Líquido OffShore (USD)'
        and value_text ~ '^[0-9]{1,3},[0-9]{2} Mi [0-9]{1,3},[0-9]{2} Mi$') as net_brl_count,
      count(*) filter (where line = 'Patrimônio Líquido Brasil (BRL) Patrimônio Líquido OffShore (USD)'
        and value_text ~ '^[0-9]{1,3},[0-9]{2} Mi [0-9]{1,3},[0-9]{2} Mi$') as net_usd_count
    from fsc_pairs group by id, owner_id, company_id, source_etag, file_name, year, month, source_sha256
  ),
  fsc_measured as materialized (
    select * from fsc_split where consolidated_brl_count = 1 and consolidated_usd_count = 1
      and net_brl_count = 1 and net_usd_count = 1 and consolidated_brl > 0
      and consolidated_usd > 0 and net_brl > 0 and net_usd > 0
    union all
    select * from fsc_combined where consolidated_brl_count = 1 and consolidated_usd_count = 1
      and net_brl_count = 1 and net_usd_count = 1 and consolidated_brl > 0
      and consolidated_usd > 0 and net_brl > 0 and net_usd > 0
  ),
  fsc_unique as materialized (
    select *, count(*) over (partition by id) as layout_count from fsc_measured
  ),
  fsc_ready as materialized (
    select id, source_etag, owner_id, company_id, year, month,
      'fsc-consolidated-ocr-v1'::text as parser_version, 2 as family_rank,
      jsonb_build_object('state', 'candidate', 'publishable', false,
        'template_version', 'v3.2', 'profile', 'consolidated_wealth',
        'unit', 'FSC Consolidado', 'family', 'consolidated_wealth_ocr',
        'layout', layout, 'period_kind', 'position', 'source_etag', source_etag,
        'source_sha256', source_sha256, 'source_extraction', '13c-v1',
        'facts', jsonb_build_array(
          jsonb_build_object('metric', 'consolidated_wealth', 'currency', 'BRL',
            'amount', consolidated_brl * 1000000, 'display_unit', 1000000,
            'year', year, 'month', month, 'period_kind', 'position', 'line', consolidated_brl_line),
          jsonb_build_object('metric', 'consolidated_wealth', 'currency', 'USD',
            'amount', consolidated_usd * 1000000, 'display_unit', 1000000,
            'year', year, 'month', month, 'period_kind', 'position', 'line', consolidated_usd_line),
          jsonb_build_object('metric', 'net_worth', 'currency', 'BRL',
            'amount', net_brl * 1000000, 'display_unit', 1000000,
            'year', year, 'month', month, 'period_kind', 'position', 'line', net_brl_line),
          jsonb_build_object('metric', 'net_worth', 'currency', 'USD',
            'amount', net_usd * 1000000, 'display_unit', 1000000,
            'year', year, 'month', month, 'period_kind', 'position', 'line', net_usd_line)),
        'checks', jsonb_build_array('ocr_words_reconstructed_by_page_block_line',
          'explicit_brl_usd_labels', 'explicit_million_scale', 'single_layout_variant')) as evidence
    from fsc_unique where layout_count = 1
  ),
  kawana_documents as materialized (
    select d.id, d.owner_id, d.company_id, d.source_etag, d.file_name, d.extracted_text,
      c.classified_year as year, c.classified_month as month,
      d.metadata->'text_ingestion'->>'sha256' as source_sha256
    from public.documents d
    join public.companies company on company.id = d.company_id and company.owner_id = d.owner_id
      and company.is_active and company.name = 'Kawana'
    join public.document_mvp_catalog c on c.id = d.id and c.owner_id = d.owner_id
      and c.source_etag = d.source_etag and c.unit = 'Kawana' and c.unit_bound
      and c.priority = 'P1' and c.route = 'reuse_text'
    where d.owner_id = p_owner_id and d.provider = 'onedrive' and not d.is_deleted
      and d.processing_status = 'completed'
      and d.source_etag = d.metadata->'text_ingestion'->>'source_etag'
      and d.metadata->'text_ingestion'->>'kind' = 'xlsx'
      and d.metadata->'text_ingestion'->>'version' = '13c-v1'
      and d.metadata->'text_ingestion'->>'sha256' ~ '^[0-9a-f]{64}$'
      and c.classified_year between 2000 and 2099 and c.classified_month between 1 and 12
      and d.file_name = to_char(make_date(c.classified_year, c.classified_month, 1), 'MM.YYYY') || ' Relatório Gerencial Kawana.xlsx'
      and not exists (select 1 from public.document_mvp_text_results r
        where r.document_id = d.id and r.source_etag = d.source_etag
          and r.parser_version = 'kawana-xlsx-cells-reconciled-v2')
      and not exists (
        select 1 from public.document_mvp_text_results r
        cross join lateral jsonb_array_elements(coalesce(r.evidence->'facts', '[]'::jsonb)) f
        where r.owner_id = d.owner_id and r.company_id = d.company_id
          and r.period_year = c.classified_year and r.period_month = c.classified_month
          and r.evidence->>'state' = 'candidate'
          and f->>'metric' in ('revenue', 'expense', 'net_result') and f->>'currency' = 'BRL')
  ),
  kawana_cells as materialized (
    select d.*, jsonb_object_agg(
      trim(jsonb_extract_path_text(raw.line::jsonb, 'at', 'sheet')) || '!' ||
        jsonb_extract_path_text(raw.line::jsonb, 'at', 'cell'),
      jsonb_build_object('type', jsonb_extract_path_text(raw.line::jsonb, 'at', 'type'),
        'value', jsonb_extract_path(raw.line::jsonb, 'value'))) as cells
    from kawana_documents d
    cross join lateral regexp_split_to_table(d.extracted_text, chr(10)) raw(line)
    where raw.line ~ '^\{"at":' and jsonb_typeof(jsonb_extract_path(raw.line::jsonb, 'at')) = 'object'
      and jsonb_extract_path_text(raw.line::jsonb, 'at', 'sheet') is not null
      and jsonb_extract_path_text(raw.line::jsonb, 'at', 'cell') ~ '^[A-Z]{1,3}[1-9][0-9]{0,6}$'
    group by d.id, d.owner_id, d.company_id, d.source_etag, d.file_name,
      d.extracted_text, d.year, d.month, d.source_sha256
    having count(*) = count(distinct trim(jsonb_extract_path_text(raw.line::jsonb, 'at', 'sheet')) ||
      '!' || jsonb_extract_path_text(raw.line::jsonb, 'at', 'cell'))
  ),
  kawana_measured as materialized (
    select c.*, chr(66 + month) as month_column,
      case when cells->('RECEITAS X DESPESAS KWN!' || chr(66 + month) || '6')->>'type' = 'n'
        and cells->('RECEITAS X DESPESAS KWN!' || chr(66 + month) || '6')->>'value' ~ '^-?[0-9]+([.][0-9]+)?$'
        then (cells->('RECEITAS X DESPESAS KWN!' || chr(66 + month) || '6')->>'value')::numeric end as result_amount,
      case when cells->('RECEITAS X DESPESAS KWN!' || chr(66 + month) || '8')->>'type' = 'n'
        and cells->('RECEITAS X DESPESAS KWN!' || chr(66 + month) || '8')->>'value' ~ '^-?[0-9]+([.][0-9]+)?$'
        then (cells->('RECEITAS X DESPESAS KWN!' || chr(66 + month) || '8')->>'value')::numeric end as expense_amount,
      case when cells->('RECEITAS X DESPESAS KWN!' || chr(66 + month) || '20')->>'type' = 'n'
        and cells->('RECEITAS X DESPESAS KWN!' || chr(66 + month) || '20')->>'value' ~ '^-?[0-9]+([.][0-9]+)?$'
        then (cells->('RECEITAS X DESPESAS KWN!' || chr(66 + month) || '20')->>'value')::numeric end as revenue_amount,
      case when cells->('DESPESAS KWN!' || chr(66 + month) || '6')->>'type' = 'n'
        and cells->('DESPESAS KWN!' || chr(66 + month) || '6')->>'value' ~ '^-?[0-9]+([.][0-9]+)?$'
        then (cells->('DESPESAS KWN!' || chr(66 + month) || '6')->>'value')::numeric end as expense_check,
      case when cells->('RECEITAS KWN!' || chr(66 + month) || '6')->>'type' = 'n'
        and cells->('RECEITAS KWN!' || chr(66 + month) || '6')->>'value' ~ '^-?[0-9]+([.][0-9]+)?$'
        then (cells->('RECEITAS KWN!' || chr(66 + month) || '6')->>'value')::numeric end as revenue_check
    from kawana_cells c
  ),
  kawana_category_rows as materialized (
    select m.id, row_number,
      trim(m.cells->('RECEITAS X DESPESAS KWN!A' || row_number)->>'value') as label,
      case when m.cells->('RECEITAS X DESPESAS KWN!' || m.month_column || row_number)->>'type' = 'n'
        and m.cells->('RECEITAS X DESPESAS KWN!' || m.month_column || row_number)->>'value' ~ '^-?[0-9]+([.][0-9]+)?$'
        then (m.cells->('RECEITAS X DESPESAS KWN!' || m.month_column || row_number)->>'value')::numeric end as amount,
      m.month_column
    from kawana_measured m cross join lateral generate_series(9, 17) row_number
  ),
  kawana_categories as materialized (
    select id, count(*) as category_count, count(distinct label) as distinct_labels,
      sum(amount) as category_sum,
      bool_and(label <> '' and amount is not null and amount <= 0) as valid_categories,
      jsonb_agg(jsonb_build_object('category', label, 'amount', abs(amount), 'currency', 'BRL',
        'sheet', 'RECEITAS X DESPESAS KWN', 'cell', month_column || row_number,
        'row', row_number) order by row_number) as evidence
    from kawana_category_rows group by id
  ),
  kawana_ready as materialized (
    select m.id, m.source_etag, m.owner_id, m.company_id, m.year, m.month,
      'kawana-xlsx-cells-reconciled-v2'::text as parser_version, 3 as family_rank,
      jsonb_build_object('state', 'candidate', 'publishable', false,
        'template_version', 'v3.2', 'profile', 'business_finance', 'unit', 'Kawana',
        'family', 'kawana_xlsx_reconciled', 'period_kind', 'monthly',
        'source_etag', m.source_etag, 'source_sha256', m.source_sha256,
        'source_extraction', '13c-v1',
        'facts', jsonb_build_array(
          jsonb_build_object('metric', 'revenue', 'currency', 'BRL', 'amount', m.revenue_amount,
            'year', m.year, 'month', m.month, 'period_kind', 'monthly', 'line', 20,
            'sheet', 'RECEITAS X DESPESAS KWN', 'cell', m.month_column || '20'),
          jsonb_build_object('metric', 'expense', 'currency', 'BRL', 'amount', abs(m.expense_amount),
            'year', m.year, 'month', m.month, 'period_kind', 'monthly', 'line', 8,
            'sheet', 'RECEITAS X DESPESAS KWN', 'cell', m.month_column || '8'),
          jsonb_build_object('metric', 'net_result', 'currency', 'BRL', 'amount', m.result_amount,
            'year', m.year, 'month', m.month, 'period_kind', 'monthly', 'line', 6,
            'sheet', 'RECEITAS X DESPESAS KWN', 'cell', m.month_column || '6')),
        'expense_categories', categories.evidence,
        'reconciliation', jsonb_build_object('expense', abs(m.expense_amount),
          'category_total', abs(m.expense_amount), 'category_count', jsonb_array_length(categories.evidence),
          'cash_balance_persisted', false)) as evidence
    from kawana_measured m join kawana_categories categories using (id)
    where categories.category_count = 9 and categories.distinct_labels = 9
      and categories.valid_categories and categories.category_sum = m.expense_amount
      and m.cells->'RECEITAS X DESPESAS KWN!A6'->>'value' = 'Resultado'
      and m.cells->'RECEITAS X DESPESAS KWN!A8'->>'value' = 'Despesa'
      and upper(m.cells->'RECEITAS X DESPESAS KWN!A20'->>'value') = 'RECEITAS'
      and m.cells->('RECEITAS X DESPESAS KWN!' || m.month_column || '4')->>'type' = 'd'
      and m.cells->('RECEITAS X DESPESAS KWN!' || m.month_column || '4')->>'value'
        = to_char(make_date(m.year, m.month, 1), 'YYYY-MM-DD 00:00:00')
      and m.cells->('RECEITAS KWN!' || m.month_column || '4')->>'value'
        = to_char(make_date(m.year, m.month, 1), 'YYYY-MM-DD 00:00:00')
      and m.cells->('DESPESAS KWN!' || m.month_column || '4')->>'value'
        = to_char(make_date(m.year, m.month, 1), 'YYYY-MM-DD 00:00:00')
      and m.expense_amount < 0 and m.expense_check = m.expense_amount
      and m.revenue_amount >= 0 and m.revenue_check = m.revenue_amount
      and m.revenue_amount + m.expense_amount = m.result_amount
  ),
  ready as materialized (
    select * from julius_ready union all select * from fsc_ready union all select * from kawana_ready
  ),
  selected as materialized (
    select * from ready order by year desc, month desc, family_rank, id limit p_limit
  ),
  inserted as (
    insert into public.document_mvp_text_results(document_id, source_etag, parser_version,
      owner_id, company_id, period_year, period_month, evidence)
    select id, source_etag, parser_version, owner_id, company_id, year, month, evidence
    from selected on conflict (document_id, source_etag, parser_version) do nothing
    returning evidence
  )
  select jsonb_build_object('status', 'ok', 'processed', count(*), 'candidates', count(*),
    'metrics', coalesce(sum(jsonb_array_length(evidence->'facts')), 0),
    'categories', coalesce(sum(jsonb_array_length(coalesce(evidence->'expense_categories', '[]'::jsonb))), 0),
    'families', jsonb_build_object(
      'julius_baer_total_assets', count(*) filter (where evidence->>'family' = 'julius_baer_total_assets'),
      'consolidated_wealth_ocr', count(*) filter (where evidence->>'family' = 'consolidated_wealth_ocr'),
      'kawana_xlsx_reconciled', count(*) filter (where evidence->>'family' = 'kawana_xlsx_reconciled')))
  into result from inserted;
  return result;
end;
$function$;

-- Permissions are intentionally unchanged. The runtime guard above enforces
-- the same service_role-only caller already used by workflow 14.
do $check$
begin
  if (select prosecdef from pg_proc where oid =
      'public.document_mvp_process_history_v32(uuid,integer)'::regprocedure)
    or (select proconfig from pg_proc where oid =
      'public.document_mvp_process_history_v32(uuid,integer)'::regprocedure)
      is distinct from array['search_path=""']::text[] then
    raise exception 'history_v32_contract_failed';
  end if;
end;
$check$;
