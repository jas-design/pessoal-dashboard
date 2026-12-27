-- Complement from consolidated PDFs. The already-validated historical XLSX
-- supplies the currency/scale anchor, not a guessed currency. No official publication.
create function public.document_mvp_process_kawana_pdf_revenue(p_owner_id uuid,p_limit integer default 3)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare result jsonb;
begin
  if p_owner_id is null or p_limit is null or p_limit not between 1 and 10 then
    raise exception 'invalid_kawana_pdf_batch';
  end if;
  if not pg_try_advisory_xact_lock(hashtextextended('mvp-batch:'||p_owner_id::text,0))
    or exists(select 1 from public.document_mvp_batch_leases where owner_id=p_owner_id and expires_at>now()) then
    return jsonb_build_object('status','busy');
  end if;
  with historical as materialized (
  select r.owner_id,r.company_id,r.period_year y,r.period_month m,
    r.document_id anchor_id,r.source_etag anchor_etag,r.evidence->>'source_sha256' anchor_sha,
    max(case when f->>'metric'='expense' and f->>'amountMinor'~'^[0-9]{1,15}$' then (f->>'amountMinor')::numeric end) expense_minor,
    max(case when f->>'metric'='net_result' and f->>'amountMinor'~'^-?[0-9]{1,15}$' then (f->>'amountMinor')::numeric end) result_minor
  from public.document_mvp_text_results r
  join public.documents d on d.id=r.document_id and d.source_etag=r.source_etag and d.owner_id=r.owner_id and d.company_id=r.company_id
  join public.companies c on c.id=r.company_id and c.owner_id=r.owner_id and c.is_active and c.name='Kawana'
  cross join lateral jsonb_array_elements(r.evidence->'facts') f
  where r.owner_id=p_owner_id and d.provider='onedrive' and not d.is_deleted
    and r.parser_version='kawana-12a3-historical-review-v1' and r.evidence->>'state'='candidate'
    and r.evidence->>'source_sha256'~'^[0-9a-f]{64}$' and r.period_year between 2000 and 2099 and r.period_month between 1 and 12
    and f->>'metric' in ('expense','net_result') and f->>'currency'='BRL'
  group by r.owner_id,r.company_id,r.period_year,r.period_month,r.document_id,r.source_etag,r.evidence->>'source_sha256'
  having count(*)=2 and count(distinct f->>'metric')=2
), anchors as (
  select h.*,count(*) over(partition by owner_id,company_id,y,m) n
  from historical h where expense_minor>0 and result_minor is not null
), pdfs as materialized (
  select h.*,d.id,d.source_etag,d.extracted_text,
    '01/01/'||h.y||' - '||to_char((make_date(h.y,h.m,1)+interval '1 month - 1 day')::date,'DD/MM/YYYY') dates,
    'Total '||(select string_agg((array['jan','fev','mar','abr','mai','jun','jul','ago','set','out','nov','dez'])[i]||'/'||h.y,' ' order by i) from generate_series(1,h.m) i) hdr
  from anchors h join public.documents d on d.owner_id=h.owner_id and d.company_id=h.company_id and d.period_year=h.y and d.period_month=h.m
  cross join lateral (select c.id from public.document_mvp_catalog c where c.id=d.id and c.unit='Kawana' and c.unit_bound
    and c.priority='P1' and c.route='reuse_text' and c.classified_year=h.y and c.classified_month=h.m and c.source_etag=d.source_etag offset 0) cat
  where h.n=1 and d.provider='onedrive' and not d.is_deleted and d.processing_status='completed'
    and d.source_etag=d.metadata->'text_ingestion'->>'source_etag'
    and octet_length(d.extracted_text) between 1 and 262144
    and d.file_name~* '^[0-9]{2}[.]20[0-9]{2} Relat[oó]rio Gerencial Kawana[.]pdf$'
    and not exists(select 1 from public.document_mvp_text_results r join public.documents rd on rd.id=r.document_id and rd.source_etag=r.source_etag and not rd.is_deleted
      cross join lateral jsonb_array_elements(r.evidence->'facts') f
      where r.owner_id=h.owner_id and r.company_id=h.company_id and r.period_year=h.y and r.period_month=h.m
        and r.evidence->>'state'='candidate' and f->>'metric'='revenue' and f->>'currency'='BRL')
), unique_pdf as (
  select p.*,count(*) over(partition by owner_id,company_id,y,m) pdf_count,
    string_to_array(replace(extracted_text,chr(13),''),chr(10)) lines
  from pdfs p
), sections as (
  select p.*,array_position(lines,'Resultado de Receitas e Despesas - '||dates) ri,
    array_position(lines,'Demonstrativo Mensal de Receitas - '||dates) di
  from unique_pdf p where pdf_count=1
    and cardinality(array_positions(lines,'Resultado de Receitas e Despesas - '||dates))=1
    and cardinality(array_positions(lines,'Demonstrativo Mensal de Receitas - '||dates))=1
), aligned as (
  select s.*,rr.rev_line
  from sections s cross join lateral (
    select min(i) rev_line from generate_series(ri+4,di-1) i
    where lines[i]~'^Receita[[:space:]]' having count(*)=1
  ) rr
  where di>ri+4 and lines[ri+1]=hdr and lines[di+1]=hdr
    and lines[ri+2]~'^Resultado[[:space:]]' and lines[ri+3]~'^Despesa[[:space:]]' and lines[di+3]~'^RECEITAS[[:space:]]'
), values_parsed as (
  select a.*,v.result_minor_pdf,v.expense_minor_pdf,v.revenue_minor_pdf,v.revenue_detail_minor,v.revenue_label_minor
  from aligned a cross join lateral (
    select max(amount) filter(where label='result') result_minor_pdf,
      max(amount) filter(where label='expense') expense_minor_pdf,
      max(amount) filter(where label='revenue') revenue_minor_pdf,
      max(amount) filter(where label='detail') revenue_detail_minor,
      max(amount) filter(where label='detail_label') revenue_label_minor
    from (
      select label,case when cardinality(tokens)=m+1 and not exists(
        select 1 from unnest(tokens) t where t !~ '^(?:[0-9]+(?:[.][0-9]{3})*,[0-9]{2}|\([0-9]+(?:[.][0-9]{3})*,[0-9]{2}\))$'
      ) then replace(replace(replace(replace(tokens[m+1],'(', '-'),')',''),'.',''),',','.')::numeric*100 end amount
      from (
        select label,regexp_split_to_array(trim(regexp_replace(row_text,prefix,'')),'[[:space:]]+') tokens
        from (values ('result',lines[ri+2],'^Resultado[[:space:]]+'),('expense',lines[ri+3],'^Despesa[[:space:]]+'),
          ('revenue',lines[rev_line],'^Receita[[:space:]]+'),('detail',lines[di+2],'^$'),
          ('detail_label',lines[di+3],'^RECEITAS[[:space:]]+')) q(label,row_text,prefix)
      ) tokens
    ) numbers
  ) v
), ready as (
  select * from values_parsed
  where result_minor_pdf=result_minor and abs(expense_minor_pdf)=expense_minor
    and revenue_minor_pdf>=0 and revenue_minor_pdf=revenue_detail_minor and revenue_minor_pdf=revenue_label_minor
    and revenue_minor_pdf-expense_minor=result_minor
), locked as materialized (
    select r.* from ready r
    join public.documents pd on pd.id=r.id and pd.source_etag=r.source_etag and pd.owner_id=r.owner_id and pd.company_id=r.company_id
      and not pd.is_deleted and pd.metadata->'text_ingestion'->>'source_etag'=pd.source_etag and pd.extracted_text=r.extracted_text
    join public.documents ad on ad.id=r.anchor_id and ad.source_etag=r.anchor_etag and ad.owner_id=r.owner_id and ad.company_id=r.company_id
      and not ad.is_deleted
    order by r.y desc,r.m desc,r.id
    limit p_limit for share of pd,ad skip locked
  ), inserted as (
    insert into public.document_mvp_text_results(document_id,source_etag,parser_version,owner_id,company_id,period_year,period_month,evidence)
    select id,source_etag,'kawana-pdf-reconciled-v1',owner_id,company_id,y,m,
      jsonb_build_object('state','candidate','template_version','v3','profile','business_finance','unit','Kawana',
        'period_kind','monthly','publishable',false,'source_priority',0,
        'text_sha256',encode(sha256(convert_to(extracted_text,'UTF8')),'hex'),
        'anchor',jsonb_build_object('document_id',anchor_id,'source_etag',anchor_etag,'source_sha256',anchor_sha,
          'parser','kawana-12a3-historical-review-v1','expense_minor',expense_minor,'result_minor',result_minor),
        'facts',jsonb_build_array(jsonb_build_object('metric','revenue','currency','BRL','amount',revenue_minor_pdf/100,
          'year',y,'month',m,'period_kind','monthly','line',rev_line,'detail_line',di+2,
          'checks',jsonb_build_array('exact_month_columns','revenue_detail_matches','expense_and_result_match_validated_xlsx','revenue_minus_expense_equals_result'))))
    from locked on conflict(document_id,source_etag,parser_version) do nothing returning 1
  )
  select jsonb_build_object('status','ok','processed',count(*),'candidates',count(*),'metrics',count(*)) into result from inserted;
  return result;
end $$;
revoke all on function public.document_mvp_process_kawana_pdf_revenue(uuid,integer) from public,anon,authenticated;
grant execute on function public.document_mvp_process_kawana_pdf_revenue(uuid,integer) to service_role;

CREATE OR REPLACE FUNCTION public.document_mvp_process_families(p_owner_id uuid, p_limit integer DEFAULT 3, p_targets jsonb DEFAULT NULL::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare result jsonb;
begin
  if p_owner_id is null or p_limit is null or p_limit not between 1 and 10
    or (p_targets is not null and jsonb_typeof(p_targets) <> 'object') then
    raise exception 'invalid_family_batch';
  end if;
  if not pg_try_advisory_xact_lock(hashtextextended('mvp-batch:'||p_owner_id::text,0))
    or exists(select 1 from public.document_mvp_batch_leases
      where owner_id=p_owner_id and expires_at>now()) then
    return jsonb_build_object('status','busy');
  end if;
  with profiles as (select * from public.document_mvp_extraction_templates_v3()), eligible as materialized (
    select d.id,d.owner_id,d.company_id,d.source_etag,d.extracted_text,c.classified_year,c.classified_month,c.unit,
      version.parser_version,p.profile,p.metric_codes,c.mapped_by_folder_id,p.template_version,
      case when c.priority='P1' and d.file_name~*p.primary_name_pattern then 0
        when c.priority='P1' then 1 when d.file_name~*p.primary_name_pattern then 2 else 3 end as source_priority
    from public.documents d cross join lateral (
      select unit,classified_year,classified_month,priority,mapped_by_folder_id from public.document_mvp_catalog c
      where c.id=d.id and c.owner_id=p_owner_id and c.source_etag=d.source_etag and c.unit_bound and c.route='reuse_text'
        and c.priority in ('P1','P2')
      offset 0
    ) c
    join profiles p on p.unit=c.unit
    cross join lateral (
      select case when c.unit in ('IRPF - FSC','Tributário')
        and left(d.extracted_text,3000)~*'(?:^|\n)imposto de renda - pessoa f[ií]sica(?:cpf:)?[[:space:]]'
        and d.extracted_text~*'declara[cç][aã]o de ajuste anual'
        then 'mvp-tax-legacy-header-v1' else 'mvp-text-families-v1' end as parser_version
    ) version
    where d.owner_id=p_owner_id and d.provider='onedrive' and not d.is_deleted and d.processing_status='completed'
      and d.source_etag=d.metadata->'text_ingestion'->>'source_etag'
      and octet_length(d.extracted_text) between 1 and 262144
      and d.file_name ilike '%.pdf' and d.file_name !~* '(recibo de entrega|comprovante|boleto|backup|c[oó]pia)'
      and (p_targets is null or p_targets->>d.id::text=d.source_etag)
      and ((p_targets is not null and p.profile='personal_investments' and c.priority='P2')
        or (d.extracted_text ~* p.header_pattern
          and (p.profile<>'personal_investments'
            or d.extracted_text~*'(saldo consolidado em|conta corrente e aplica[cç][oõ]es autom[aá]ticas)')
          and (p.profile<>'international_investments' or d.extracted_text~*'monthly account statement'
            or (d.extracted_text like '%ASSET ALLOCATION%' and d.extracted_text like '%ALL VALUES ARE DISPLAYED IN USD%'))))
      and not exists(select 1 from public.document_mvp_text_results r where r.document_id=d.id
        and r.source_etag=d.source_etag and (r.parser_version=version.parser_version or r.evidence->>'state'='candidate'))
    order by c.classified_year desc nulls last,c.classified_month desc nulls last,
      source_priority,c.mapped_by_folder_id desc nulls last,d.id for share of d skip locked limit p_limit
  ), evaluated as materialized (
    select e.*,p_targets is not null and e.unit='FSC PF' as fsc_p2,
      public.document_mvp_evaluate_families(extracted_text,classified_year,classified_month)
      || case when p_targets is not null and e.unit='FSC PF'
        then coalesce(public.document_mvp_evaluate_text(extracted_text,'pdf',unit,classified_year,classified_month)->'facts','[]'::jsonb)
        else '[]'::jsonb end as facts
    from eligible e
  ), usable as materialized (
    select e.id,e.owner_id,e.company_id,e.source_etag,e.unit,e.fsc_p2,f.fact,c.position_series,e.source_priority,
      e.parser_version='mvp-tax-legacy-header-v1' as legacy_tax,
      coalesce((f.fact->>'year')::int,e.classified_year) as year,
      case when e.fsc_p2 then e.classified_month else (f.fact->>'month')::int end as month,
      case when e.fsc_p2 then 'position' else f.fact->>'period_kind' end as period_kind,
      row_number() over(partition by e.owner_id,e.company_id,
        case when e.fsc_p2 or c.position_series then f.fact->>'as_of'
          when e.parser_version='mvp-tax-legacy-header-v1' then f.fact->>'year' else e.extracted_text end,
        f.fact->>'metric',f.fact->>'currency' order by e.source_priority,e.id) as source_rank
    from evaluated e cross join lateral jsonb_array_elements(e.facts) f(fact)
    cross join lateral (select f.fact->>'metric' in (
      'investment_consolidated_balance','cash_and_automatic_investments_balance','offshore_statement_total_value',
      'offshore_cash_availability','offshore_fixed_income_and_preferreds','offshore_mutual_funds') as position_series) c
    where f.fact->>'metric'=any(e.metric_codes)
      and (not e.fsc_p2 or f.fact->>'metric' in (
      'investment_equity_gross_subtotal','investment_consolidated_balance','cash_and_automatic_investments_balance'))
      and (e.parser_version<>'mvp-tax-legacy-header-v1' or f.fact->>'period_kind'='annual')
  ), ready as (
    select u.* from usable u where source_rank=1
    -- A second report for the same exact indicator/period is supplemental, not additive.
    and not exists (
      select 1 from usable v
      where v.owner_id=u.owner_id and v.company_id=u.company_id
        and v.year=u.year and v.month is not distinct from u.month
        and v.period_kind=u.period_kind
        and v.fact->>'as_of' is not distinct from u.fact->>'as_of'
        and v.fact->>'metric'=u.fact->>'metric' and v.fact->>'currency'=u.fact->>'currency'
        and ((v.fact->>'amount')::numeric is distinct from (u.fact->>'amount')::numeric
          or (v.source_priority,v.id)<(u.source_priority,u.id))
    )
    and not exists (
      select 1 from usable v where u.legacy_tax
        and v.company_id=u.company_id and v.year=u.year
        and v.fact->>'metric'=u.fact->>'metric' and v.fact->>'currency'=u.fact->>'currency'
        and v.fact->>'amount' is distinct from u.fact->>'amount'
    )
    and not exists (
      select 1 from usable v where u.position_series
        and v.company_id=u.company_id and v.year=u.year and v.month=u.month
        and v.fact->>'metric'=u.fact->>'metric' and v.fact->>'currency'=u.fact->>'currency'
        and (v.fact->>'amount',v.fact->>'as_of') is distinct from (u.fact->>'amount',u.fact->>'as_of')
    )
    and not exists (
      select 1 from public.document_mvp_text_results r join public.documents d
        on d.id=r.document_id and d.source_etag=r.source_etag and d.owner_id=r.owner_id and d.company_id=r.company_id
      cross join lateral jsonb_array_elements(r.evidence->'facts') f(fact)
      where r.owner_id=u.owner_id and not d.is_deleted and r.evidence->>'state'='candidate'
        and f.fact->>'metric'=u.fact->>'metric' and f.fact->>'currency'=u.fact->>'currency'
        and ((u.fsc_p2 and r.company_id=u.company_id and f.fact->>'as_of'=u.fact->>'as_of')
          or (u.position_series
            and r.company_id=u.company_id and r.period_year=u.year and r.period_month=u.month)
          or (u.legacy_tax and r.company_id=u.company_id and r.period_year=u.year and r.period_month is null)
          or (d.provider='onedrive' and r.company_id=u.company_id and r.period_year=u.year
            and r.period_month is not distinct from u.month
            and coalesce(f.fact->>'period_kind', r.evidence->>'period_kind')=u.period_kind
            and f.fact->>'as_of' is not distinct from u.fact->>'as_of')
          or exists(select 1 from eligible e where e.id=u.id and e.extracted_text=d.extracted_text))
    )
    and not exists (
      select 1 from eligible e join public.documents d on d.owner_id=e.owner_id and d.id<>e.id
        and not d.is_deleted and d.source_etag=d.metadata->'text_ingestion'->>'source_etag'
        and d.extracted_text=e.extracted_text
      where e.id=u.id and e.unit='Tributário'
        and exists(select 1 from public.companies c where c.id=d.company_id and c.owner_id=e.owner_id and c.name='IRPF - FSC')
    )
  ), bundled as (
    select id,min(year) as year,min(month) as month,min(period_kind) as period_kind,
      jsonb_agg(fact order by (fact->>'line')::int) as facts
    from ready group by id
    having count(distinct (year,month,period_kind))=1
  ), inserted as (
    insert into public.document_mvp_text_results(document_id,source_etag,parser_version,owner_id,company_id,period_year,period_month,evidence)
    select e.id,e.source_etag,e.parser_version,e.owner_id,e.company_id,b.year,b.month,
      jsonb_strip_nulls(jsonb_build_object('state',case when b.id is null then 'exception' else 'candidate' end,
        'reason',case when b.id is null then
          case when not exists(select 1 from usable u where u.id=e.id) then
            case when e.profile='business_finance' and e.extracted_text !~* '(R[$]|valores (expressos )?em reais|\mBRL\M|\mUSD\M|\mEUR\M)'
              then 'presentation_currency_or_scale_unconfirmed' else 'unsupported_layout_or_missing_evidence' end
          else 'duplicate_or_conflicting_evidence' end end,
        'profile',e.profile,'template_version',e.template_version,'source_priority',e.source_priority,'routing_basis',case when e.mapped_by_folder_id then 'folder_id_and_content' else 'validated_unit_and_content' end,
        'unit',e.unit,'period_kind',b.period_kind,'facts',coalesce(b.facts,'[]'::jsonb)))
    from evaluated e left join bundled b using(id)
    where p_targets is null or b.id is not null
    on conflict(document_id,source_etag,parser_version) do nothing
    returning evidence
  )
  select jsonb_build_object('status','ok','processed',count(*),
    'candidates',count(*) filter(where evidence->>'state'='candidate'),
    'metrics',coalesce(sum(jsonb_array_length(evidence->'facts')),0))
  into result from inserted;
  -- Only use the complement when the scheduled primary family queue is empty.
  -- Explicit target calls retain their existing scope.
  if p_targets is null and (result->>'processed')::int=0 then
    return public.document_mvp_process_kawana_pdf_revenue(p_owner_id,p_limit);
  end if;
  return result;
end
$function$;
