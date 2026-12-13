-- Read-only preview. Pass a small JSON object of document IDs and current ETags.
with targets as (
  select key::uuid as document_id, value as source_etag
  from jsonb_each_text('{}'::jsonb)
), sources as materialized (
  select d.id, d.owner_id, d.company_id, d.source_etag, d.extracted_text,
    c.unit, c.classified_year, c.classified_month
  from targets t
  join public.documents d on d.id=t.document_id and d.source_etag=t.source_etag
  join public.document_mvp_catalog c on c.id=d.id and c.owner_id=d.owner_id
  where not d.is_deleted and d.processing_status='completed' and c.unit_bound
    and c.priority in ('P1','P2') and c.route='reuse_text'
    and d.file_name ilike '%.pdf' and d.file_name !~* '(comprovante|recibo|backup|c[oó]pia)'
    and d.source_etag=d.metadata->'text_ingestion'->>'source_etag'
    and octet_length(d.extracted_text) between 1 and 262144
), lines as materialized (
  select s.id, l.number, lower(btrim(regexp_replace(l.raw,'[[:space:]]+',' ','g'))) as label
  from sources s cross join lateral
    regexp_split_to_table(s.extracted_text,chr(10)) with ordinality l(raw,number)
), families(name, title, date_label, metric, value_label) as (values
  ('account_statement','extrato (banc[aá]rio|de conta( corrente)?)',
    'data (?:do extrato|de encerramento)','cash_balance','saldo final'),
  ('balance_sheet','balan[cç]o patrimonial',
    'data[- ]base|encerramento em','equity','patrim[oô]nio l[ií]quido'),
  ('investment_position','extrato de (posi[cç][aã]o|investimentos)|posi[cç][aã]o consolidada',
    'data (?:da|de) posi[cç][aã]o|posi[cç][aã]o em','investment_gross_balance',
    'saldo bruto (?:total|consolidado)|total bruto (?:da carteira|dos investimentos)')
), supported as (
  select s.id, f.*, min(l.number) as header_line
  from sources s join lines l on l.id=s.id
  join families f on l.label ~ ('^('||f.title||')$')
  group by s.id, f.name, f.title, f.date_label, f.metric, f.value_label
  having count(*)=1
), dates as (
  select f.id, f.name, min(l.number) as date_line, min(m.parts[1]) as raw_date
  from supported f join lines l on l.id=f.id
  cross join lateral regexp_match(l.label,
    '^(?:'||f.date_label||')[: ]+((?:0[1-9]|[12][0-9]|3[01])/(?:0[1-9]|1[0-2])/20[0-9]{2})$') m(parts)
  where l.label ~ ('^('||f.date_label||')[: ]')
  -- Different dates in the same layout require manual review.
  group by f.id,f.name
  having count(*)=1 and count(m.parts)=1
), values_found as (
  select f.id,f.name,min(l.number) as line,min(m.parts[2]) as currency,min(m.parts[3]) as amount
  from supported f join lines l on l.id=f.id
  cross join lateral regexp_match(l.label,'^('||f.value_label||
    ')[: ]+(r[$]|brl|us[$]|usd) *(-?[0-9]+(\.[0-9]{3})*,[0-9]{2}|-?[0-9]+(,[0-9]{3})*\.[0-9]{2})$') m(parts)
  where l.label ~ ('^('||f.value_label||')[: ]')
  group by f.id,f.name
  having count(*)=1 and count(m.parts)=1
), ready as (
  select s.id,s.owner_id,s.company_id,s.source_etag,s.unit,f.name,f.metric,f.header_line,
    v.line,d.date_line,
    make_date(right(d.raw_date,4)::int,substring(d.raw_date,4,2)::int,1)
      + (left(d.raw_date,2)::int-1) as as_of,
    case when v.currency in ('r$','brl') then 'BRL' else 'USD' end as currency,
    case when v.currency in ('r$','brl')
      then replace(replace(v.amount,'.',''),',','.') else replace(v.amount,',','') end::numeric as amount
  from sources s join supported f on f.id=s.id join values_found v on (v.id,v.name)=(f.id,f.name)
  join dates d on (d.id,d.name)=(f.id,f.name)
  where s.classified_year=right(d.raw_date,4)::int and s.classified_month=substring(d.raw_date,4,2)::int
    and left(d.raw_date,2)::int <= extract(day from
      make_date(right(d.raw_date,4)::int,substring(d.raw_date,4,2)::int,1)+interval '1 month - 1 day')
    and length(v.amount)<=24
    and ((v.currency in ('r$','brl') and v.amount ~ '^-?[0-9]+(\.[0-9]{3})*,[0-9]{2}$')
      or (v.currency in ('us$','usd') and v.amount ~ '^-?[0-9]+(,[0-9]{3})*\.[0-9]{2}$'))
)
select id, owner_id, company_id, source_etag, unit, name as family, metric, header_line,
  line,date_line,as_of,currency,amount,'position' as period_kind
from ready;
