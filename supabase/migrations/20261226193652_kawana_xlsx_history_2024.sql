-- Extend the proven 2024 layout on the existing Workflow 14 RPC.
-- The previous 2025 rule and the function ACL remain in place.
create or replace function public.document_mvp_process_kawana_xlsx_reconciled(
  p_owner_id uuid,
  p_limit integer default 6
) returns jsonb language plpgsql security invoker set search_path='' as $$
declare result jsonb;
begin
  if p_owner_id is null or p_limit is null or p_limit not between 1 and 10 then
    raise exception 'invalid_kawana_xlsx_batch';
  end if;
  if not pg_try_advisory_xact_lock(hashtextextended('mvp-batch:'||p_owner_id::text,0))
    or exists(select 1 from public.document_mvp_batch_leases where owner_id=p_owner_id and expires_at>now()) then
    return jsonb_build_object('status','busy');
  end if;

  with eligible as materialized (
    select d.id,d.owner_id,d.company_id,d.source_etag,d.file_name,d.extracted_text,
      c.classified_year y,c.classified_month m,d.metadata->'text_ingestion'->>'sha256' source_sha256
    from public.documents d
    join public.companies co on co.id=d.company_id and co.owner_id=d.owner_id and co.is_active and co.name='Kawana'
    cross join lateral (
      select classified_year,classified_month from public.document_mvp_catalog c
      where c.id=d.id and c.owner_id=d.owner_id and c.source_etag=d.source_etag
        and c.unit='Kawana' and c.unit_bound and c.priority='P1' and c.route='reuse_text'
      offset 0
    ) c
    where d.owner_id=p_owner_id and d.provider='onedrive' and not d.is_deleted
      and d.processing_status='completed'
      and ((c.classified_year=2025 and c.classified_month between 1 and 6)
        or (c.classified_year=2024 and c.classified_month between 9 and 12
          and exists (select 1 from public.document_content_jobs j
            where j.document_id=d.id and j.owner_id=d.owner_id and j.source_etag=d.source_etag
              and j.kind='xlsx' and j.status='extracted'
              and j.execution_id=d.metadata->'text_ingestion'->>'execution_id')))
      and d.file_name=to_char(make_date(c.classified_year,c.classified_month,1),'MM.YYYY')||' Relatório Gerencial Kawana.xlsx'
      and d.source_etag=d.metadata->'text_ingestion'->>'source_etag'
      and d.metadata->'text_ingestion'->>'kind'='xlsx'
      and d.metadata->'text_ingestion'->>'version'='13c-v1'
      and d.metadata->'text_ingestion'->>'sha256'~'^[0-9a-f]{64}$'
      and jsonb_typeof(d.metadata->'text_ingestion'->'sheets')='array'
      and exists(select 1 from jsonb_array_elements_text(d.metadata->'text_ingestion'->'sheets') s where trim(s)='RESUMO KWM')
      and exists(select 1 from jsonb_array_elements_text(d.metadata->'text_ingestion'->'sheets') s where trim(s)='RECEITAS X DESPESAS KWN')
      and exists(select 1 from jsonb_array_elements_text(d.metadata->'text_ingestion'->'sheets') s where trim(s)='RECEITAS KWN')
      and exists(select 1 from jsonb_array_elements_text(d.metadata->'text_ingestion'->'sheets') s where trim(s)='DESPESAS KWN')
      and exists(select 1 from jsonb_array_elements_text(d.metadata->'text_ingestion'->'sheets') s where trim(s)='Itaú Apl Kawana')
      and octet_length(d.extracted_text) between 1 and 262144
      and not exists(select 1 from public.document_mvp_text_results r where r.document_id=d.id
        and r.source_etag=d.source_etag and r.parser_version='kawana-xlsx-cells-reconciled-v1')
      and not exists(
        select 1 from public.document_mvp_text_results r
        cross join lateral jsonb_array_elements(coalesce(r.evidence->'facts','[]'::jsonb)) f
        where r.owner_id=d.owner_id and r.company_id=d.company_id and r.period_year=c.classified_year
          and r.period_month=c.classified_month and r.evidence->>'state'='candidate'
          and f->>'metric' in ('revenue','expense','net_result') and f->>'currency'='BRL'
      )
    order by c.classified_year desc,c.classified_month desc,d.id limit p_limit for share of d skip locked
  ), parsed as materialized (
    select e.id,e.owner_id,e.company_id,e.source_etag,e.y,e.m,e.source_sha256,
      jsonb_object_agg(trim(j->'at'->>'sheet')||'!'||(j->'at'->>'cell'),
      jsonb_build_object('type',j->'at'->>'type','value',j->'value')) cells
    from eligible e
    cross join lateral string_to_table(e.extracted_text,E'\n') raw(line)
    cross join lateral (select case when raw.line is json object then raw.line::jsonb end as j) data
    where jsonb_typeof(j->'at')='object' and j->'at'->>'sheet' is not null and j->'at'->>'cell'~'^[A-Z]{1,3}[1-9][0-9]{0,6}$'
    group by e.id,e.owner_id,e.company_id,e.source_etag,e.y,e.m,e.source_sha256
    having count(*)=count(distinct trim(j->'at'->>'sheet')||'!'||(j->'at'->>'cell'))
  ), measured as materialized (
    select p.*,x.col,x.header,x.prior_label,
      case when p.cells->('RECEITAS X DESPESAS KWN!'||x.col||'6')->>'type'='n'
        and p.cells->('RECEITAS X DESPESAS KWN!'||x.col||'6')->>'value'~'^-?[0-9]+([.][0-9]+)?$'
        then (p.cells->('RECEITAS X DESPESAS KWN!'||x.col||'6')->>'value')::numeric end result_amount,
      case when p.cells->('RECEITAS X DESPESAS KWN!'||x.col||'8')->>'type'='n'
        and p.cells->('RECEITAS X DESPESAS KWN!'||x.col||'8')->>'value'~'^-?[0-9]+([.][0-9]+)?$'
        then (p.cells->('RECEITAS X DESPESAS KWN!'||x.col||'8')->>'value')::numeric end expense_amount,
      case when p.cells->('RECEITAS X DESPESAS KWN!'||x.col||'20')->>'type'='n'
        and p.cells->('RECEITAS X DESPESAS KWN!'||x.col||'20')->>'value'~'^-?[0-9]+([.][0-9]+)?$'
        then (p.cells->('RECEITAS X DESPESAS KWN!'||x.col||'20')->>'value')::numeric end revenue_amount,
      case when p.cells->('DESPESAS KWN!'||x.col||'6')->>'type'='n'
        and p.cells->('DESPESAS KWN!'||x.col||'6')->>'value'~'^-?[0-9]+([.][0-9]+)?$'
        then (p.cells->('DESPESAS KWN!'||x.col||'6')->>'value')::numeric end expense_check,
      case when p.cells->('RECEITAS KWN!'||x.col||'6')->>'type'='n'
        and p.cells->('RECEITAS KWN!'||x.col||'6')->>'value'~'^-?[0-9]+([.][0-9]+)?$'
        then (p.cells->('RECEITAS KWN!'||x.col||'6')->>'value')::numeric end revenue_check
    from parsed p cross join lateral (
      select chr(66+p.m) col,to_char(make_date(p.y,p.m,1),'YYYY-MM-DD 00:00:00') header,
        'Saldo até '||to_char(make_date(p.y,p.m,1)-1,'DD/MM/YYYY') prior_label
    ) x
  ), category_rows as materialized (
    select m.id,row_no,trim(m.cells->('RECEITAS X DESPESAS KWN!A'||row_no)->>'value') label,
      case when m.cells->('RECEITAS X DESPESAS KWN!'||m.col||row_no)->>'type'='n'
        and m.cells->('RECEITAS X DESPESAS KWN!'||m.col||row_no)->>'value'~'^-?[0-9]+([.][0-9]+)?$'
        then (m.cells->('RECEITAS X DESPESAS KWN!'||m.col||row_no)->>'value')::numeric end amount,
      m.col
    from measured m cross join lateral generate_series(9,17) row_no
  ), categories as materialized (
    select id,count(*) category_count,count(distinct label) distinct_labels,sum(amount) category_sum,
      bool_and(nullif(label,'') is not null and amount is not null and amount<=0) valid_categories,
      jsonb_agg(jsonb_build_object('category',label,'amount',abs(amount),'currency','BRL',
        'sheet','RECEITAS X DESPESAS KWN','cell',col||row_no,'row',row_no) order by row_no) evidence
    from category_rows group by id
  ), ready as materialized (
    select m.*,
      case when c.category_count=9 and c.distinct_labels=9 and c.valid_categories
        and c.category_sum=m.expense_amount then c.evidence else '[]'::jsonb end expense_categories,
      count(*) over(partition by m.owner_id,m.company_id,m.y,m.m) period_sources
    from measured m join categories c using(id)
    where (m.y=2024 or (c.category_count=9 and c.distinct_labels=9 and c.valid_categories
      and c.category_sum=m.expense_amount))
      and m.cells->'RECEITAS X DESPESAS KWN!A6'->>'value'='Resultado'
      and m.cells->'RECEITAS X DESPESAS KWN!A8'->>'value'='Despesa'
      and upper(m.cells->'RECEITAS X DESPESAS KWN!A20'->>'value')='RECEITAS'
      and m.cells->('RECEITAS X DESPESAS KWN!'||m.col||'4')->>'type'='d'
      and m.cells->('RECEITAS X DESPESAS KWN!'||m.col||'4')->>'value'=m.header
      and m.cells->('RECEITAS KWN!'||m.col||'4')->>'type'='d'
      and m.cells->('RECEITAS KWN!'||m.col||'4')->>'value'=m.header
      and m.cells->('DESPESAS KWN!'||m.col||'4')->>'type'='d'
      and m.cells->('DESPESAS KWN!'||m.col||'4')->>'value'=m.header
      and m.expense_amount<0 and m.expense_check=m.expense_amount
      and m.revenue_amount>=0 and m.revenue_check=m.revenue_amount
      and m.revenue_amount+m.expense_amount=m.result_amount
      and m.cells->'Itaú Apl Kawana!J4'->>'value'='Saldo'
      and m.cells->'Itaú Apl Kawana!B5'->>'value'=m.prior_label
  ), inserted as (
    insert into public.document_mvp_text_results(
      document_id,source_etag,parser_version,owner_id,company_id,period_year,period_month,evidence
    )
    select id,source_etag,'kawana-xlsx-cells-reconciled-v1',owner_id,company_id,y,m,
      jsonb_build_object('state','candidate','template_version','v3.1','profile','business_finance',
        'unit','Kawana','period_kind','monthly','publishable',false,'source_priority',0,
        'source_sha256',source_sha256,'source_extraction','13c-v1','bank_sheet_review_only',true,
        'facts',jsonb_build_array(
          jsonb_build_object('metric','revenue','currency','BRL','amount',revenue_amount,'year',y,'month',m,
            'period_kind','monthly','line',20,'sheet','RECEITAS X DESPESAS KWN','cell',col||'20',
            'checks',jsonb_build_array('RECEITAS KWN!'||col||'6','revenue_minus_expense_equals_result')),
          jsonb_build_object('metric','expense','currency','BRL','amount',abs(expense_amount),'year',y,'month',m,
            'period_kind','monthly','line',8,'sheet','RECEITAS X DESPESAS KWN','cell',col||'8',
            'checks',jsonb_build_array('DESPESAS KWN!'||col||'6')
              || case when jsonb_array_length(expense_categories)>0
                then jsonb_build_array('categories_equal_expense') else '[]'::jsonb end),
          jsonb_build_object('metric','net_result','currency','BRL','amount',result_amount,'year',y,'month',m,
            'period_kind','monthly','line',6,'sheet','RECEITAS X DESPESAS KWN','cell',col||'6',
            'checks',jsonb_build_array('revenue_minus_expense_equals_result'))
        ),
        'expense_categories',expense_categories,
        'reconciliation',jsonb_build_object('expense',abs(expense_amount),
          'category_total',case when jsonb_array_length(expense_categories)>0 then abs(expense_amount) end,
          'category_status',case when jsonb_array_length(expense_categories)>0 then 'reconciled' else 'not_reconciled' end,
          'category_count',jsonb_array_length(expense_categories),'cash_balance_persisted',false))
    from ready where period_sources=1
    on conflict(document_id,source_etag,parser_version) do nothing
    returning evidence
  )
  select jsonb_build_object('status','ok','processed',count(*),'candidates',count(*),
    'metrics',coalesce(sum(jsonb_array_length(evidence->'facts')),0),
    'categories',coalesce(sum(jsonb_array_length(evidence->'expense_categories')),0))
  into result from inserted;
  return result;
end $$;
