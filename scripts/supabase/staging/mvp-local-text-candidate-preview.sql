-- Consulta somente leitura. A lista bruta e os valores permanecem no banco.
-- O filtro inicial limita a triagem; o avaliador exige período e evidência para cada métrica.
-- Compare observações patrimoniais por unidade, data, métrica e moeda sem somar posições.
with eligible as materialized (
  select d.id, d.owner_id, d.company_id, d.extracted_text, c.priority, c.unit, c.classified_year, c.classified_month
  from public.document_mvp_catalog c join public.documents d using (id)
  where c.priority in ('P1','P2') and c.route = 'reuse_text' and c.unit_bound
    and d.processing_status = 'completed' and not d.is_deleted and d.file_name ilike '%.pdf'
    and d.metadata->'text_ingestion'->>'source_etag' = d.source_etag
    and c.classified_year between 2000 and 2099 and octet_length(d.extracted_text) between 1 and 262144
    and d.extracted_text ~* '(demonstra[cç][aã]o do resultado|balan[cç]o patrimonial|informe de rendimentos|investimentos)'
    and not exists (select 1 from public.document_mvp_text_results r where r.document_id=d.id and r.source_etag=d.source_etag)
  order by c.priority,d.id limit 200
), evaluated as materialized (
  select id,owner_id,company_id,priority,unit,classified_year,
    public.document_mvp_evaluate_text(extracted_text,'pdf',unit,classified_year,classified_month) as evidence
  from eligible
),
candidate_facts as (
  select e.*, fact->>'metric' as metric, fact->>'as_of' as position_date,
    fact->>'currency' as currency, (fact->>'amount')::numeric as amount
  from evaluated e cross join lateral jsonb_array_elements(evidence->'facts') fact
  where evidence->>'state'='candidate'
), existing_positions as materialized (
  select r.owner_id,r.company_id,fact->>'metric' as metric,fact->>'as_of' as position_date,
    fact->>'currency' as currency,(fact->>'amount')::numeric as amount
  from public.document_mvp_text_results r join public.documents d on d.id=r.document_id
  cross join lateral jsonb_array_elements(r.evidence->'facts') fact
  where r.parser_version='mvp-text-v1' and r.evidence->>'state'='candidate'
    and not d.is_deleted and d.owner_id=r.owner_id and d.company_id=r.company_id
    and d.source_etag=r.source_etag
), reviewed as (
  select f.*,case
    when position_date is null then 'revisar_outro_tipo_de_periodo'
    when exists (select 1 from existing_positions e where e.owner_id=f.owner_id and e.company_id=f.company_id
      and e.metric=f.metric and e.currency=f.currency and e.position_date=f.position_date and e.amount=f.amount)
      then 'mesma_posicao_e_valor_em_revisao'
    when exists (select 1 from existing_positions e where e.owner_id=f.owner_id and e.company_id=f.company_id
      and e.metric=f.metric and e.currency=f.currency and e.position_date=f.position_date)
      then 'posicao_coincidente_revisar_origem'
    when count(*) over (partition by owner_id,company_id,metric,currency,position_date)>1
      then 'revisar_coincidencia_no_lote'
    else 'posicao_sem_coincidencia' end as review_state
  from candidate_facts f
)
select priority,unit,classified_year as year,metric,review_state,count(*) as facts
from reviewed group by 1,2,3,4,5 order by 1,2,3,4,5;
