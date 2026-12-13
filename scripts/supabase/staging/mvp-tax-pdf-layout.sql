begin;

-- A prior text exception plus standalone summary labels narrows admission to a layout failure.
create function public.document_mvp_tax_layout_targets(p_owner_id uuid)
returns table(document_id uuid, source_etag text, drive_id text, item_id text, file_size bigint, unit text, year integer)
language sql stable security invoker set search_path = '' as $$
  select d.id,d.source_etag,d.external_drive_id,d.external_file_id,d.file_size,c.unit,
    (period.parts[1])::int
  from public.documents d
  cross join lateral regexp_match(d.extracted_text,
    'ano[- ]calend[aá]rio[ :\n]+(20[0-9]{2})[[:space:]]*exerc[ií]cio[ :\n]+(20[0-9]{2})','i') period(parts)
  join public.document_mvp_catalog c on c.id=d.id and c.source_etag=d.source_etag
  where d.owner_id=p_owner_id and d.provider='onedrive' and not d.is_deleted and d.processing_status='completed'
    and d.source_etag=d.metadata->'text_ingestion'->>'source_etag'
    and d.external_drive_id is not null and d.external_file_id is not null
    and d.file_size between 1 and 8388608 and octet_length(d.extracted_text) between 1 and 262144
    and d.file_name ilike '%.pdf' and d.file_name !~* '(recibo de entrega|comprovante|boleto|backup|c[oó]pia)'
    and c.unit_bound and c.priority in ('P1','P2') and c.route='reuse_text' and c.unit in ('Tributário','IRPF - FSC')
    and (period.parts[2])::int=(period.parts[1])::int+1
    and (c.classified_year is null or c.classified_year in ((period.parts[1])::int,(period.parts[2])::int))
    and d.extracted_text~*'declara[cç][aã]o de ajuste anual' and d.extracted_text~*'(^|\n)resumo([[:space:]]|$)'
    and (select count(distinct lower(x.m[2])) from regexp_matches(d.extracted_text,
      '(^|\n)(imposto devido|imposto a restituir|saldo imposto a pagar|imposto retido na fonte do titular)[[:blank:]\r]*(?=\n|$)','gi') x(m))>=2
    and exists(select 1 from public.document_mvp_text_results r where r.document_id=d.id and r.source_etag=d.source_etag
      and r.parser_version in ('mvp-text-families-v1','mvp-tax-legacy-header-v1') and r.evidence->>'state'='exception'
      and r.evidence->>'reason' in ('insufficient_or_duplicate_evidence','unsupported_layout_or_missing_evidence'))
    and not exists(select 1 from public.document_mvp_text_results r where r.document_id=d.id and r.source_etag=d.source_etag
      and (r.evidence->>'state'='candidate' or r.parser_version='mvp-tax-pdf-layout-v1'))
    and not exists(select 1 from public.documents o join public.companies a on a.id=o.company_id
      where c.unit='Tributário' and a.name='IRPF - FSC' and o.owner_id=d.owner_id and o.provider='onedrive'
        and not o.is_deleted and o.metadata->'text_ingestion'->>'source_etag'=o.source_etag and o.extracted_text=d.extracted_text)
  order by case c.unit when 'Tributário' then 0 else 1 end,(period.parts[1])::int desc,d.id
$$;

create function public.document_mvp_begin_tax_layout(p_owner_id uuid)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  target record;
  claim uuid:=gen_random_uuid();
begin
  if not pg_try_advisory_xact_lock(hashtextextended('mvp-batch:'||p_owner_id::text,0))
    or exists(select 1 from public.document_mvp_batch_leases where owner_id=p_owner_id and expires_at>now()) then
    return jsonb_build_object('status','busy');
  end if;
  select * into target from public.document_mvp_tax_layout_targets(p_owner_id) limit 1;
  if not found then return jsonb_build_object('status','no_eligible_document'); end if;
  insert into public.document_mvp_batch_leases(owner_id,token,expires_at) values(p_owner_id,claim,now()+interval '4 minutes')
  on conflict(owner_id) do update set token=excluded.token,expires_at=excluded.expires_at;
  return to_jsonb(target)||jsonb_build_object('status','claimed','token',claim);
end $$;

create function public.document_mvp_complete_tax_layout(
  p_owner_id uuid,p_token uuid,p_document_id uuid,p_source_etag text,p_payload jsonb
) returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  target record;
  company uuid;
  worker_facts jsonb;
  currency_ref jsonb;
  facts jsonb:='[]'::jsonb;
  reason text:='unsupported_or_conflicting_tax_summary';
  inserted int;
begin
  if not pg_try_advisory_xact_lock(hashtextextended('mvp-batch:'||p_owner_id::text,0))
    or not exists(select 1 from public.document_mvp_batch_leases
      where owner_id=p_owner_id and token=p_token and expires_at>now()) then
    return jsonb_build_object('status','lease_unavailable');
  end if;
  select * into target from public.document_mvp_tax_layout_targets(p_owner_id) limit 1;
  if not found or (target.document_id,target.source_etag) is distinct from (p_document_id,p_source_etag) then
    perform public.document_mvp_finish_batch(p_owner_id,p_token);
    return jsonb_build_object('status','source_changed');
  end if;
  select company_id into company from public.documents
    where id=p_document_id and owner_id=p_owner_id and source_etag=p_source_etag and not is_deleted for share;
  if not found then
    perform public.document_mvp_finish_batch(p_owner_id,p_token);
    return jsonb_build_object('status','source_changed');
  end if;
  worker_facts:=p_payload->'tax_evidence'->'facts';
  currency_ref:=p_payload->'tax_evidence'->'currency_reference';
  if p_payload is null then
    perform public.document_mvp_finish_batch(p_owner_id,p_token);
    return jsonb_build_object('status','structured_source_or_worker_unavailable','documents',0,'facts',0);
  end if;
  if p_payload->'metadata'->>'text_format'='pdf-positioned-tax-v1'
    and p_payload->'metadata'->>'sha256' ~ '^[0-9a-f]{64}$'
    and p_payload->'tax_evidence'->>'year'=target.year::text
    and p_payload->'tax_evidence'->>'exercise'=(target.year+1)::text
    and p_payload->'tax_evidence'->>'currency'='BRL'
    and currency_ref->>'label'='Valores em Reais' and currency_ref->>'page' ~ '^([1-9]|[12][0-9]|30)$'
    and jsonb_typeof(worker_facts)='array' and jsonb_array_length(worker_facts) between 1 and 5 then
    with labels(metric,original,canonical) as (values
      ('income_tax_due','total do imposto devido','Imposto devido'),
      ('tax_withheld','imposto retido na fonte do titular','Imposto retido na fonte do titular'),
      ('income_tax_balance_due','saldo imposto a pagar','Saldo imposto a pagar'),
      ('tax_refund','imposto a restituir','Imposto a restituir'),
      ('taxable_income','total de rendimentos tributáveis','Total de rendimentos tributáveis')
    ), received as materialized (
      select e.fact, l.metric,l.canonical
      from jsonb_array_elements(worker_facts) e(fact)
      join labels l on l.metric=e.fact->>'metric' and l.original=lower(e.fact->>'source_label')
      where e.fact->>'source_decimal' ~ '^([0-9]{1,3}(\.[0-9]{3})+|[0-9]{1,16}),[0-9]{2}$'
        and length(e.fact->>'source_decimal')<=24
        and e.fact->>'page' ~ '^([1-9]|[12][0-9]|30)$' and e.fact->>'line' ~ '^[1-9][0-9]{0,4}$'
        and jsonb_typeof(e.fact->'boxes')='array' and jsonb_array_length(e.fact->'boxes')=2
        and (select count(*) from jsonb_array_elements(worker_facts) u(other)
          where u.other->>'metric'=l.metric)=1
    ), validated as (
      select v.fact
      from jsonb_array_elements(public.document_mvp_evaluate_families(
         'IMPOSTO SOBRE A RENDA - PESSOA FÍSICA'||chr(10)||'DECLARAÇÃO DE AJUSTE ANUAL'||chr(10)
         ||'ANO-CALENDÁRIO '||target.year::text||'EXERCÍCIO '||(target.year+1)::text||chr(10)
         ||coalesce((select string_agg(canonical||' '||(fact->>'source_decimal'),chr(10)) from received),''),
         target.year,null)) v(fact)
    )
    select coalesce(jsonb_agg((v.fact-'line')||r.fact order by (r.fact->>'line')::int),'[]'::jsonb) into facts
    from validated v join received r on r.metric=v.fact->>'metric'
    where not exists(select 1 from public.document_mvp_text_results old
      join public.documents d on d.id=old.document_id and d.source_etag=old.source_etag and not d.is_deleted
      cross join lateral jsonb_array_elements(old.evidence->'facts') a(fact)
      where old.company_id=company and old.period_year=target.year and old.evidence->>'state'='candidate'
        and a.fact->>'metric'=r.metric and a.fact->>'currency'='BRL');
    if jsonb_array_length(facts)=0 then reason:='duplicate_or_conflicting_tax_evidence'; end if;
  end if;
  insert into public.document_mvp_text_results(document_id,source_etag,parser_version,owner_id,company_id,period_year,period_month,evidence)
  values(p_document_id,p_source_etag,'mvp-tax-pdf-layout-v1',p_owner_id,company,target.year,null,
    jsonb_strip_nulls(jsonb_build_object('state',case when jsonb_array_length(facts)>0 then 'candidate' else 'exception' end,
      'reason',case when jsonb_array_length(facts)=0 then reason end,'unit',target.unit,'profile','tax','period_kind','annual',
      'currency_reference',currency_ref,'source_sha256',p_payload->'metadata'->>'sha256','facts',facts)))
  on conflict(document_id,source_etag,parser_version) do nothing;
  get diagnostics inserted=row_count;
  perform public.document_mvp_finish_batch(p_owner_id,p_token);
  return jsonb_build_object('status','ok','documents',inserted,'facts',case when inserted=1 then jsonb_array_length(facts) else 0 end);
end $$;

revoke all on function public.document_mvp_tax_layout_targets(uuid), public.document_mvp_begin_tax_layout(uuid),
  public.document_mvp_complete_tax_layout(uuid,uuid,uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.document_mvp_tax_layout_targets(uuid), public.document_mvp_begin_tax_layout(uuid),
  public.document_mvp_complete_tax_layout(uuid,uuid,uuid,text,jsonb) to service_role;
commit;
