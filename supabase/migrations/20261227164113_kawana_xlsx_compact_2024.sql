-- Continue Workflow 14's exact-version XLSX reconciliation for the compact 2024 originals.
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
      c.classified_year y,c.classified_month m,
      c.classified_year=2024 and c.classified_month in (1,2,4,5,6,7,8) compact_2024,
      d.metadata->'text_ingestion'->>'sha256' source_sha256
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
        or (c.classified_year=2024 and (c.classified_month between 9 and 12 or c.classified_month in (1,2,4,5,6,7,8))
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
      and (
        (c.classified_year=2024 and c.classified_month in (1,2,4,5,6,7,8)
          and (select array_agg(btrim(s) order by btrim(s) collate "C") from
            jsonb_array_elements_text(d.metadata->'text_ingestion'->'sheets') s)
            in (array['ATIVOS KWN','Capa Relatório2','DESPESAS KWN','RECEITAS KWN','RECEITAS X DESPESAS KWN','RESUMO KWM'] collate "C",
                array['ATIVOS KWN','Capa Relatório2','DESPESAS KWN','Fluxo de Caixa 2024','RECEITAS KWN','RECEITAS X DESPESAS KWN','RESUMO KWM'] collate "C"))
        or (not (c.classified_year=2024 and c.classified_month in (1,2,4,5,6,7,8))
          and exists(select 1 from jsonb_array_elements_text(d.metadata->'text_ingestion'->'sheets') s
            where trim(s)='Itaú Apl Kawana'))
      )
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
    select e.id,e.owner_id,e.company_id,e.source_etag,e.y,e.m,e.compact_2024,e.source_sha256,
      jsonb_object_agg(trim(j->'at'->>'sheet')||'!'||(j->'at'->>'cell'),
      jsonb_build_object('type',j->'at'->>'type','value',j->'value')) cells
    from eligible e
    cross join lateral string_to_table(e.extracted_text,E'\n') raw(line)
    cross join lateral (select case when raw.line is json object then raw.line::jsonb end as j) data
    where jsonb_typeof(j->'at')='object' and j->'at'->>'sheet' is not null and j->'at'->>'cell'~'^[A-Z]{1,3}[1-9][0-9]{0,6}$'
    group by e.id,e.owner_id,e.company_id,e.source_etag,e.y,e.m,e.compact_2024,e.source_sha256
    having count(*)=count(distinct trim(j->'at'->>'sheet')||'!'||(j->'at'->>'cell'))
  ), june_operands as materialized (
    -- Recognize June's exact formulas and the blank H27 operand in the complete 13C scan.
    select p.id,k.group_name,
      sum(case when c->>'type'='n' and c->>'value' ~ '^-?[0-9]+([.][0-9]+)?$'
        then round((c->>'value')::numeric,2) end) amount
    from parsed p cross join lateral (
      select 'summary' group_name,'RECEITAS X DESPESAS KWN!H'||n cell from generate_series(9,18) n
      union all select 'detail','DESPESAS KWN!H'||n from unnest(array[8,12,27,31,53,58,86,92,97]) n
      union all select 'subgroup','DESPESAS KWN!H'||n from generate_series(40,51) n
    ) k
    cross join lateral (select p.cells->k.cell as c) v
    where p.compact_2024 and p.m=6
      and p.cells->'RECEITAS X DESPESAS KWN!H8'=jsonb_build_object('type','f','value','=SUM(H9:H18)')
      and p.cells->'RECEITAS X DESPESAS KWN!H6'=jsonb_build_object('type','f','value','=H8+H20')
      and p.cells->'DESPESAS KWN!H6'=jsonb_build_object('type','f','value','=H8+H12+H27+H31+H39+H53+H58+H86+H92+H97')
      and p.cells->'DESPESAS KWN!H39'=jsonb_build_object('type','f','value','=SUM(H40:H51)')
    group by p.id,k.group_name
    having bool_and(case when c is null then k.group_name in ('subgroup','summary')
        or k.cell='DESPESAS KWN!H27'
      when c->>'type'='n' and c->>'value' ~ '^-?[0-9]+([.][0-9]+)?$'
        then abs((c->>'value')::numeric-round((c->>'value')::numeric,2)) < 0.000001
      else false end)
  ), june_totals as materialized (
    select id,max(amount) filter(where group_name='summary') expense,
      max(amount) filter(where group_name='detail') + max(amount) filter(where group_name='subgroup') expense_check
    from june_operands group by id having count(amount)=3
  ), measured as materialized (
    select p.*,x.col,x.header,x.prior_label,j.id is not null derived_formula,
      case when j.id is not null and p.cells->'RECEITAS X DESPESAS KWN!H20'->>'type'='n'
        and p.cells->'RECEITAS X DESPESAS KWN!H20'->>'value' ~ '^[0-9]+([.][0-9]+)?$'
        then j.expense + (p.cells->'RECEITAS X DESPESAS KWN!H20'->>'value')::numeric
        when p.cells->('RECEITAS X DESPESAS KWN!'||x.col||'6')->>'type'='n'
        and p.cells->('RECEITAS X DESPESAS KWN!'||x.col||'6')->>'value'~'^-?[0-9]+([.][0-9]+)?$'
        then (p.cells->('RECEITAS X DESPESAS KWN!'||x.col||'6')->>'value')::numeric end result_amount,
      case when j.id is not null then j.expense
        when p.cells->('RECEITAS X DESPESAS KWN!'||x.col||'8')->>'type'='n'
        and p.cells->('RECEITAS X DESPESAS KWN!'||x.col||'8')->>'value'~'^-?[0-9]+([.][0-9]+)?$'
        then (p.cells->('RECEITAS X DESPESAS KWN!'||x.col||'8')->>'value')::numeric end expense_amount,
      case when p.cells->('RECEITAS X DESPESAS KWN!'||x.col||'20')->>'type'='n'
        and p.cells->('RECEITAS X DESPESAS KWN!'||x.col||'20')->>'value'~'^-?[0-9]+([.][0-9]+)?$'
        then (p.cells->('RECEITAS X DESPESAS KWN!'||x.col||'20')->>'value')::numeric end revenue_amount,
      case when j.id is not null then j.expense_check
        when p.cells->('DESPESAS KWN!'||x.col||'6')->>'type'='n'
        and p.cells->('DESPESAS KWN!'||x.col||'6')->>'value'~'^-?[0-9]+([.][0-9]+)?$'
        then (p.cells->('DESPESAS KWN!'||x.col||'6')->>'value')::numeric end expense_check,
      case when p.cells->('RECEITAS KWN!'||x.col||'6')->>'type'='n'
        and p.cells->('RECEITAS KWN!'||x.col||'6')->>'value'~'^-?[0-9]+([.][0-9]+)?$'
        then (p.cells->('RECEITAS KWN!'||x.col||'6')->>'value')::numeric end revenue_check
    from parsed p cross join lateral (
      select chr(66+p.m) col,to_char(make_date(p.y,p.m,1),'YYYY-MM-DD 00:00:00') header,
        'Saldo até '||to_char(make_date(p.y,p.m,1)-1,'DD/MM/YYYY') prior_label
    ) x left join june_totals j on j.id=p.id
  ), category_rows as materialized (
    select m.id,row_no,trim(m.cells->('RECEITAS X DESPESAS KWN!A'||row_no)->>'value') label,
      case when m.cells->('RECEITAS X DESPESAS KWN!'||m.col||row_no)->>'type'='n'
        and m.cells->('RECEITAS X DESPESAS KWN!'||m.col||row_no)->>'value'~'^-?[0-9]+([.][0-9]+)?$'
        then case when m.compact_2024
          and abs(v.raw_amount-round(v.raw_amount,2)) < 0.000001
          then round(v.raw_amount,2) else v.raw_amount end end amount,
      m.col,m.compact_2024,
      m.cells->('RECEITAS X DESPESAS KWN!'||m.col||row_no) is null blank
    from measured m cross join lateral generate_series(9,case when m.compact_2024 then 18 else 17 end) row_no
    cross join lateral (select case when m.cells->('RECEITAS X DESPESAS KWN!'||m.col||row_no)->>'value' ~ '^-?[0-9]+([.][0-9]+)?$'
      then (m.cells->('RECEITAS X DESPESAS KWN!'||m.col||row_no)->>'value')::numeric end raw_amount) v
  ), categories as materialized (
    select id,count(*) category_count,count(distinct label) distinct_labels,sum(amount) category_sum,
      bool_and(nullif(label,'') is not null
        and (amount is not null and amount<=0 or compact_2024 and blank)) valid_categories,
      jsonb_agg(jsonb_build_object('category',label,'amount',abs(amount),'currency','BRL',
        'sheet','RECEITAS X DESPESAS KWN','cell',col||row_no,'row',row_no) order by row_no)
        filter (where amount is not null) evidence
    from category_rows group by id
  ), ready as materialized (
    select m.*,
      case when c.category_count=case when m.compact_2024 then 10 else 9 end
        and c.distinct_labels=c.category_count and c.valid_categories
        and c.category_sum=m.expense_amount then c.evidence else '[]'::jsonb end expense_categories,
      count(*) over(partition by m.owner_id,m.company_id,m.y,m.m) period_sources
    from measured m join categories c using(id)
    where (m.y=2024 or (c.category_count=9 and c.distinct_labels=9 and c.valid_categories
      and c.category_sum=m.expense_amount))
      and m.cells->'RECEITAS X DESPESAS KWN!A6'->>'value'='Resultado'
      and m.cells->'RECEITAS X DESPESAS KWN!A8'->>'value'='Despesa'
      and (upper(m.cells->'RECEITAS X DESPESAS KWN!A20'->>'value')='RECEITAS'
        or (m.y=2024 and m.cells->'RECEITAS X DESPESAS KWN!A20'->>'value'='Receita'))
      and m.cells->('RECEITAS X DESPESAS KWN!'||m.col||'4')->>'type'='d'
      and m.cells->('RECEITAS X DESPESAS KWN!'||m.col||'4')->>'value'=m.header
      and m.cells->('RECEITAS KWN!'||m.col||'4')->>'type'='d'
      and m.cells->('RECEITAS KWN!'||m.col||'4')->>'value'=m.header
      and m.cells->('DESPESAS KWN!'||m.col||'4')->>'type'='d'
      and m.cells->('DESPESAS KWN!'||m.col||'4')->>'value'=m.header
      and m.expense_amount<0 and m.expense_check=m.expense_amount
      and m.revenue_amount>=0 and m.revenue_check=m.revenue_amount
      and m.revenue_amount+m.expense_amount=m.result_amount
      and ((m.compact_2024 and m.cells->'RECEITAS X DESPESAS KWN!A18'->>'value'='VEÍCULOS')
        or (not m.compact_2024 and m.cells->'Itaú Apl Kawana!J4'->>'value'='Saldo'
          and m.cells->'Itaú Apl Kawana!B5'->>'value'=m.prior_label))
  ), inserted as (
    insert into public.document_mvp_text_results(
      document_id,source_etag,parser_version,owner_id,company_id,period_year,period_month,evidence
    )
    select id,source_etag,'kawana-xlsx-cells-reconciled-v1',owner_id,company_id,y,m,
      jsonb_build_object('state','candidate','template_version','v3.1','profile','business_finance',
        'unit','Kawana','period_kind','monthly','publishable',false,'source_priority',0,
        'source_sha256',source_sha256,'source_extraction','13c-v1','bank_sheet_review_only',true,
        'derived_formula',derived_formula,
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
