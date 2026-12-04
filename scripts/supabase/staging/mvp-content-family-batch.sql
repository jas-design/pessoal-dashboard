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
  with eligible as materialized (
    select d.id,d.owner_id,d.company_id,d.source_etag,d.extracted_text,c.classified_year,c.classified_month,c.unit
    from public.documents d cross join lateral (
      select unit,classified_year,classified_month,priority from public.document_mvp_catalog c
      where c.id=d.id and c.owner_id=p_owner_id and c.unit_bound and c.route='reuse_text'
        and c.priority in ('P1','P2')
      offset 0
    ) c
    where d.owner_id=p_owner_id and not d.is_deleted and d.processing_status='completed'
      and d.source_etag=d.metadata->'text_ingestion'->>'source_etag'
      and octet_length(d.extracted_text) between 1 and 262144
      and d.file_name ilike '%.pdf' and d.file_name !~* '(recibo de entrega|comprovante|boleto|backup|c[oó]pia)'
      and ((p_targets is not null and p_targets->>d.id::text=d.source_etag and c.unit='FSC PF' and c.priority='P2')
        or (p_targets is null and d.extracted_text ~*
          '(declara[cç][aã]o de ajuste anual|monthly account statement|patrim[oô]nio l[ií]quido brasil|demonstra[cç][aã]o do resultado)'))
      and not exists(select 1 from public.document_mvp_text_results r where r.document_id=d.id
        and r.source_etag=d.source_etag and (r.parser_version='mvp-text-families-v1' or r.evidence->>'state'='candidate'))
    order by c.priority,d.id for share of d skip locked limit p_limit
  ), evaluated as materialized (
    select e.*,case when p_targets is not null
      then public.document_mvp_evaluate_text(extracted_text,'pdf',unit,classified_year,classified_month)->'facts'
      else public.document_mvp_evaluate_families(extracted_text,classified_year,classified_month) end as facts
    from eligible e
  ), usable as materialized (
    select e.id,e.owner_id,e.company_id,e.source_etag,e.unit,f.fact,
      coalesce((f.fact->>'year')::int,e.classified_year) as year,
      case when p_targets is not null then e.classified_month else (f.fact->>'month')::int end as month,
      case when p_targets is not null then 'position' else f.fact->>'period_kind' end as period_kind,
      row_number() over(partition by e.owner_id,e.company_id,
        case when p_targets is null then e.extracted_text else f.fact->>'as_of' end,
        f.fact->>'metric',f.fact->>'currency' order by e.id) as source_rank
    from evaluated e cross join lateral jsonb_array_elements(e.facts) f(fact)
    where p_targets is null or f.fact->>'metric'='investment_equity_gross_subtotal'
  ), ready as (
    select u.* from usable u where source_rank=1
    and not exists (
      select 1 from public.document_mvp_text_results r join public.documents d
        on d.id=r.document_id and d.source_etag=r.source_etag and d.owner_id=r.owner_id and d.company_id=r.company_id
      cross join lateral jsonb_array_elements(r.evidence->'facts') f(fact)
      where r.owner_id=u.owner_id and not d.is_deleted and r.evidence->>'state'='candidate'
        and f.fact->>'metric'=u.fact->>'metric' and f.fact->>'currency'=u.fact->>'currency'
        and ((p_targets is not null and r.company_id=u.company_id and f.fact->>'as_of'=u.fact->>'as_of')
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
    select e.id,e.source_etag,'mvp-text-families-v1',e.owner_id,e.company_id,b.year,b.month,
      jsonb_build_object('state',case when b.id is null then 'exception' else 'candidate' end,
        'unit',e.unit,'period_kind',b.period_kind,'facts',coalesce(b.facts,'[]'::jsonb))
    from eligible e left join bundled b using(id)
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
