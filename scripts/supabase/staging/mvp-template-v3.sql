-- Abort if a concurrent deploy has changed the function since the inspected baseline.
do $baseline$
begin
  if md5(pg_get_functiondef('public.document_mvp_process_families(uuid,integer,jsonb)'::regprocedure)) <> 'e165a0f285dcb8276e942e62d2db8aa4'
  then raise exception 'template_v3_baseline_changed'; end if;
end $baseline$;
-- FABIO template V3: existing Route A RPC, original parser versions, review-only persistence.
-- No changes to RLS, publication, other workflows, or existing facts.
-- Preserve the proven extraction allowlists; planned metrics are not enabled by this registry.
create function public.document_mvp_extraction_templates_v3()
returns table(unit text, profile text, header_pattern text, metric_codes text[], primary_name_pattern text, template_version text)
language sql immutable security invoker set search_path='' as $templates$
  select p.unit,p.profile,p.header_pattern,p.metric_codes,
    case p.unit
      when 'Kawana' then '(relat[oó]rio gerencial|\mDRE\M|demonstra[cç][aã]o do resultado)'
      when 'Lábia' then '(\mDRE\M|demonstra[cç][aã]o do resultado|balan[cç]o patrimonial)'
      when 'FSC PF' then '(extrato mensal|posi[cç][aã]o consolidada|relat[oó]rio consolidado)'
      when 'FSC Consolidado' then '(consolidado|patrim[oô]nio)'
      when 'FSC Offshore' then '(monthly account statement|statement|extrato de posi[cç][aã]o)'
      when 'IRPF - FSC' then '(declara[cç][aã]o|\mDIRPF\M|\mIRPF\M)'
      when 'Tributário' then '(declara[cç][aã]o|\mDIRPF\M|\mIRPF\M)'
    end,
    'v3.0'::text
  from (values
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
        'offshore_fixed_income_and_preferreds','offshore_mutual_funds'])
  ) p(unit,profile,header_pattern,metric_codes);
$templates$;
revoke all on function public.document_mvp_extraction_templates_v3() from public,anon,authenticated;
grant execute on function public.document_mvp_extraction_templates_v3() to service_role;

CREATE OR REPLACE FUNCTION public.document_mvp_process_families(p_owner_id uuid, p_limit integer DEFAULT 3, p_targets jsonb DEFAULT NULL::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY INVOKER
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
  return result;
end
$function$;

-- Fail the migration rather than widen permissions or install an incomplete registry.
do $check$
begin
  if (select count(*) from public.document_mvp_extraction_templates_v3())<>7
    or (select count(distinct unit) from public.document_mvp_extraction_templates_v3())<>7
    or exists(select 1 from public.document_mvp_extraction_templates_v3()
      where cardinality(metric_codes)=0 or primary_name_pattern is null or template_version<>'v3.0')
    or has_function_privilege('anon','public.document_mvp_extraction_templates_v3()','EXECUTE')
    or has_function_privilege('authenticated','public.document_mvp_extraction_templates_v3()','EXECUTE')
    or not has_function_privilege('service_role','public.document_mvp_extraction_templates_v3()','EXECUTE')
    or has_function_privilege('anon','public.document_mvp_process_families(uuid,integer,jsonb)','EXECUTE')
    or has_function_privilege('authenticated','public.document_mvp_process_families(uuid,integer,jsonb)','EXECUTE')
    or not has_function_privilege('service_role','public.document_mvp_process_families(uuid,integer,jsonb)','EXECUTE')
  then raise exception 'template_v3_contract_failed'; end if;
end $check$;
-- Exercise the actual batch plan without creating synthetic production records.
do $dry_run$
declare probe_owner constant uuid := '00000000-0000-0000-0000-000000000000'; result jsonb;
begin
  if exists(select 1 from public.documents where owner_id=probe_owner)
    or exists(select 1 from public.document_mvp_batch_leases where owner_id=probe_owner)
  then raise exception 'template_v3_probe_owner_not_empty'; end if;
  result := public.document_mvp_process_families(probe_owner,1,'{}'::jsonb);
  if result is distinct from '{"status":"ok","processed":0,"candidates":0,"metrics":0}'::jsonb
  then raise exception 'template_v3_probe_failed'; end if;
end $dry_run$;
