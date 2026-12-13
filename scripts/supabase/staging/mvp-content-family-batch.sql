-- Install only after authorization, following mvp-content-family-evaluator.sql.
-- Called by the existing Route A next to its current text processor.
create function public.document_mvp_process_families(
  p_owner_id uuid, p_limit integer default 3, p_targets jsonb default null
) returns jsonb language plpgsql security invoker set search_path = '' as $$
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
  with profiles(unit, profile, header_pattern, metric_codes) as (values
    ('Kawana','business_finance','demonstra[cç][aã]o do resultado',
      array['net_revenue','operating_expense','net_result']),
    ('Lábia','business_finance','demonstra[cç][aã]o do resultado',
      array['net_revenue','operating_expense','net_result']),
    ('Tributário','tax','declara[cç][aã]o de ajuste anual',
      array['taxable_income','income_tax_due','tax_withheld','income_tax_balance_due','tax_refund']),
    ('IRPF - FSC','tax','declara[cç][aã]o de ajuste anual',
      array['taxable_income','income_tax_due','tax_withheld','income_tax_balance_due','tax_refund']),
    ('FSC PF','personal_investments','extrato mensal',
      array['investment_equity_gross_subtotal','investment_consolidated_balance','cash_and_automatic_investments_balance']),
    ('FSC Consolidado','consolidated_wealth','patrim[oô]nio (l[ií]quido|consolidado) (brasil|offshore)',
      array['consolidated_wealth','net_worth']),
    ('FSC Offshore','international_investments','monthly account statement|Morgan Stanley Private Wealth Management,',
      array['investment_account_value','offshore_statement_total_value','offshore_cash_availability',
        'offshore_fixed_income_and_preferreds','offshore_mutual_funds']),
    (null,'documental',null,array[]::text[])
  ), eligible as materialized (
    select d.id,d.owner_id,d.company_id,d.source_etag,d.extracted_text,c.classified_year,c.classified_month,c.unit,
      version.parser_version,p.profile,p.metric_codes,c.mapped_by_folder_id
    from public.documents d cross join lateral (
      select unit,classified_year,classified_month,priority,mapped_by_folder_id from public.document_mvp_catalog c
      where c.id=d.id and c.owner_id=p_owner_id and c.source_etag=d.source_etag and c.unit_bound and c.route='reuse_text'
        and c.priority in ('P1','P2')
      offset 0
    ) c
    left join profiles match on match.unit=c.unit
    join profiles p on p.unit is not distinct from match.unit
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
    order by case c.unit when 'Kawana' then 0 when 'Lábia' then 1 when 'Tributário' then 2 else 3 end,
      c.priority,c.mapped_by_folder_id desc nulls last,d.id for share of d skip locked limit p_limit
  ), evaluated as materialized (
    select e.*,p_targets is not null and e.unit='FSC PF' as fsc_p2,
      public.document_mvp_evaluate_families(extracted_text,classified_year,classified_month)
      || case when p_targets is not null and e.unit='FSC PF'
        then coalesce(public.document_mvp_evaluate_text(extracted_text,'pdf',unit,classified_year,classified_month)->'facts','[]'::jsonb)
        else '[]'::jsonb end as facts
    from eligible e
  ), usable as materialized (
    select e.id,e.owner_id,e.company_id,e.source_etag,e.unit,e.fsc_p2,f.fact,c.position_series,
      e.parser_version='mvp-tax-legacy-header-v1' as legacy_tax,
      coalesce((f.fact->>'year')::int,e.classified_year) as year,
      case when e.fsc_p2 then e.classified_month else (f.fact->>'month')::int end as month,
      case when e.fsc_p2 then 'position' else f.fact->>'period_kind' end as period_kind,
      row_number() over(partition by e.owner_id,e.company_id,
        case when e.fsc_p2 or c.position_series then f.fact->>'as_of'
          when e.parser_version='mvp-tax-legacy-header-v1' then f.fact->>'year' else e.extracted_text end,
        f.fact->>'metric',f.fact->>'currency' order by e.id) as source_rank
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
        'profile',e.profile,'routing_basis',case when e.mapped_by_folder_id then 'folder_id_and_content' else 'validated_unit_and_content' end,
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
  return result;
end
$$;
revoke all on function public.document_mvp_process_families(uuid,integer,jsonb) from public,anon,authenticated;
grant execute on function public.document_mvp_process_families(uuid,integer,jsonb) to service_role;
