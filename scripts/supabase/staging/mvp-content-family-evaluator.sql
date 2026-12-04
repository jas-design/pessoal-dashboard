-- Local staging. Selection requires a classified unit, a primary PDF and text for its current ETag.
-- Only individual facts with explicit document context enter review.
create function public.document_mvp_evaluate_families(
  p_text text, p_year integer, p_month integer
) returns jsonb language sql immutable security invoker set search_path = '' as $$
-- BEGIN FAMILY SELECT
with lines as materialized (
  select n, regexp_replace(btrim(raw, chr(13)||chr(9)||' '), '[[:blank:]]+', ' ', 'g') as line
  from regexp_split_to_table(
    case when octet_length(p_text) between 1 and 262144 then p_text else '' end, chr(10)
  ) with ordinality t(raw,n)
),
tax_years as (
  select (m[1])::int as year, (m[2])::int as exercise
  from lines cross join lateral regexp_match(line,
    '^ano[- ]calend[aá]rio (20[0-9]{2}) *exerc[ií]cio (20[0-9]{2})$', 'i') m
),
tax_context as (
  select min(year) as year from tax_years
  having count(distinct year)=1 and bool_and(exercise=year+1)
    and (p_year is null or min(year)=p_year or min(exercise)=p_year)
    and exists(select 1 from lines where line ~* 'declara[cç][aã]o de ajuste anual')
    and exists(select 1 from lines where line ~* 'imposto sobre a renda.{0,6}pessoa f[ií]sica')
),
tax_labels(label,metric) as (values
  ('imposto devido','income_tax_due'),
  ('imposto retido na fonte do titular','tax_withheld'),
  ('saldo imposto a pagar','income_tax_balance_due'),
  ('imposto a restituir','tax_refund'),
  ('total de rendimentos tribut[aá]veis','taxable_income')
),
tax_facts as (
  select 'annual' as period_kind, year, null::int as month, null::date as as_of, null::numeric as display_unit,
    metric,n as line, 'BRL' as currency, replace(replace(m[1],'.',''),',','.')::numeric as amount
  from lines cross join tax_context cross join tax_labels
  cross join lateral regexp_match(line,
    '^'||label||'[: ]+(?:R[$] *)?(-?(?:[0-9]{1,3}(?:[.][0-9]{3})+|[0-9]+),[0-9]{2})$', 'i') m
  where length(m[1])<=24
),
usd_header as (
  select n,m,(array_position(array['January','February','March','April','May','June','July',
    'August','September','October','November','December'],m[1])) as month
  from lines cross join lateral regexp_match(line,
    '^Monthly Account Statement *(January|February|March|April|May|June|July|August|September|October|November|December) +([0-9]{1,2}), +(20[0-9]{2}) *[-–] *\1 +([0-9]{1,2}), +\3 *In US Dollars$') m
),
usd_context as (
  select n,month,p_year as year,
    case when (m[4])::int between 1 and extract(day from make_date(p_year,month,1)+interval '1 month - 1 day')
      then make_date(p_year,month,1)+(m[4]::int-1) end as as_of
  from usd_header
  where month=p_month and m[3]::int=p_year and m[2]::int=1
),
usd_facts as (
  select 'position',u.year,u.month,u.as_of,null::numeric,'investment_account_value',v.n,'USD',
    replace(a[1],',','')::numeric
  from usd_context u join lines l on l.n between u.n+1 and u.n+40 and l.line='Total Account Value:'
  join lateral (
    select n,line from lines where n between l.n+1 and l.n+3 and line<>'' order by n limit 1
  ) v on true
  cross join lateral regexp_match(v.line, '^[$]?((?:[0-9]{1,3}(?:,[0-9]{3})+|[0-9]+)\.[0-9]{2})$') a
  where u.as_of is not null and length(a[1])<=24
),
consolidated_context as (
  select p_year as year,p_month as month,r.n
  from lines r
  where p_year between 2000 and 2099 and p_month between 1 and 12
    and r.n between 3 and 14
    and lower(r.line)=(array['jan','fev','mar','abr','mai','jun','jul','ago','set','out','nov','dez'])[p_month]||'/'||right(p_year::text,2)
    and exists(select 1 from lines where n<r.n and line='Portfólio Consolidado Externo por Entidade (USD)')
    and exists(select 1 from lines where n=r.n+1 and line='Portfólio Consolidado')
),
consolidated_labels(label,currency) as (values
  ('Patrimônio Líquido Brasil (BRL)','BRL'),
  ('Patrimônio Líquido OffShore (USD)','USD')
),
consolidated_facts as (
  select 'position',c.year,c.month,null::date,
    1000000::numeric/power(10::numeric,length(split_part(a[1],',',2))),
    'net_worth',v.n,m.currency,replace(a[1],',','.')::numeric*1000000
  from consolidated_context c cross join consolidated_labels m
  join lines l on l.n between c.n+2 and c.n+20 and lower(l.line)=lower(m.label)
  join lines v on v.n=l.n+1
  cross join lateral regexp_match(v.line, '^(-?[0-9]{1,6},[0-9]{1,3}) Mi$') a
),
income_period as (
  select h.n,p_year as year,p_month as month,
    case when (m[2])::int between 1 and extract(day from make_date(p_year,p_month,1)+interval '1 month - 1 day')
      then make_date(p_year,p_month,1)+(m[2]::int-1) end as as_of
  from lines h join lines r on r.n between h.n-5 and h.n-1
  cross join lateral regexp_match(r.line, '^01/01/(20[0-9]{2}) - ([0-9]{2})/([0-9]{2})/\1$') m
  where p_year between 2000 and 2099 and p_month between 1 and 12
    and m[1]::int=p_year and m[3]::int=p_month
    and h.line ~* '^demonstra[cç][aã]o do resultado do exerc[ií]cio em '
    and right(h.line,10)=right(r.line,10)
    and exists(select 1 from lines where line ~* '^valores(?: expressos)? em (?:reais|r[$])\.?$')
),
income_rows(label,metric) as (values
  ('receita l[ií]quida','net_revenue'),
  ('despesas operacionais','operating_expense'),
  ('(?:preju[ií]zo|lucro) do exerc[ií]cio','net_result')
),
income_facts as (
  select case when p.month=12 and extract(day from p.as_of)=31 then 'annual' else 'cumulative' end,
    p.year,p.month,p.as_of,null::numeric,m.metric,v.n,'BRL',
    replace(replace(a[2],'.',''),',','.')::numeric * case when a[1]='(' then -1 else 1 end
  from income_period p cross join income_rows m
  join lines l on l.n>p.n and l.line ~* ('^'||m.label||'$')
  join lines v on v.n=l.n-1
  cross join lateral regexp_match(v.line, '^(\(?)((?:[0-9]{1,3}(?:[.][0-9]{3})+|[0-9]+),[0-9]{2})(\)?)$') a
  where p.as_of is not null and length(a[2])<=24 and (a[1]='(')=(a[3]=')')
    and not exists(select 1 from lines where n>p.n and n<l.n and line ~* '^demonstra[cç][aã]o do resultado')
),
facts as (
  select * from tax_facts union all select * from usd_facts
  union all select * from consolidated_facts
  union all select * from income_facts
),
unique_facts as (
  select *, count(*) over (partition by metric,currency) as matches from facts
)
select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
  'period_kind',period_kind,'year',year,'month',month,'as_of',as_of,
  'metric',metric,'line',line,'currency',currency,'amount',amount,'display_unit',display_unit
)) order by line) filter(where matches=1), '[]'::jsonb)
from unique_facts
-- END FAMILY SELECT
$$;
revoke all on function public.document_mvp_evaluate_families(text,integer,integer) from public,anon,authenticated;
grant execute on function public.document_mvp_evaluate_families(text,integer,integer) to service_role;
