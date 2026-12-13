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
  union all
  select right(a.line,4)::int, right(b.line,4)::int
  from lines a join lines b on b.n=a.n+1
  where a.line~*'^ano[- ]calend[aá]rio 20[0-9]{2}$'
    and b.line~*'^exerc[ií]cio 20[0-9]{2}$'
),
tax_context as (
  select min(year) as year,
    not exists(select 1 from lines where line ~* 'imposto sobre a renda.{0,6}pessoa f[ií]sica') as legacy
  from tax_years
  having count(distinct year)=1 and bool_and(exercise=year+1)
    and (p_year is null or min(year)=p_year or min(exercise)=p_year)
    and exists(select 1 from lines where line ~* 'declara[cç][aã]o de ajuste anual')
    and (
      exists(select 1 from lines where line ~* 'imposto sobre a renda.{0,6}pessoa f[ií]sica')
      or exists(select 1 from lines h
        join lines a on a.n between h.n+1 and h.n+3
        join lines d on d.n between a.n+1 and a.n+4
        where h.n<=35 and h.line~*'^imposto de renda - pessoa f[ií]sica(?:cpf:)?$'
          and a.line~*'^ano[- ]calend[aá]rio 20[0-9]{2}(?: *exerc[ií]cio 20[0-9]{2})?$'
          and d.line~*'^declara[cç][aã]o de ajuste anual(?: simplificada)?$')
    )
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
    metric,tax_line.n as line, 'BRL' as currency, replace(replace(m[1],'.',''),',','.')::numeric as amount
  from lines tax_line cross join tax_context cross join tax_labels
  cross join lateral regexp_match(tax_line.line,
    '^'||label||'[: ]+(?:R[$] *)?(-?(?:[0-9]{1,3}(?:[.][0-9]{3})+|[0-9]+),[0-9]{2})$', 'i') m
  where length(m[1])<=24
    and (not legacy or exists(select 1 from lines h where h.n between tax_line.n-36 and tax_line.n-1 and h.line='RESUMO'))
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
offshore_statement as (
  select p_year as year,p_month as month,
    (make_date(p_year,p_month,1)+interval '1 month - 1 day')::date as as_of,
    v.n as line,replace(v.line,'$','') as closing
  from lines h join lines v on v.n=h.n+1
  cross join lateral regexp_match(h.line,
    '^Ending Total Value [(]as of ([0-9]{1,2})/([0-9]{1,2})/([0-9]{2})[)]$') m
  where h.n<=10 and p_year between 2000 and 2099 and p_month between 1 and 12
    and m[1]::int=p_month and m[3]::int=p_year%100
    and m[2]::int=extract(day from make_date(p_year,p_month,1)+interval '1 month - 1 day')
    and v.line~'^[$](?:[0-9]{1,3}(?:,[0-9]{3})+|[0-9]+)[.][0-9]{2}$' and length(v.line)<=24
    and exists(select 1 from lines r where r.n<=20 and r.line=
      'CLIENT STATEMENT For the Period '||
      (array['January','February','March','April','May','June','July','August','September','October','November','December'])[p_month]||
      ' 1-'||m[2]||', '||p_year::text)
    and exists(select 1 from lines r where r.n<=40 and r.line like 'Morgan Stanley Private Wealth Management,%')
    and exists(select 1 from lines r where r.n<=80 and r.line like '%UNLESS SPECIFICALLY NOTED, ALL VALUES ARE DISPLAYED IN USD')
),
offshore_allocations as (
  select s.*,h.n as section,t.n as total_line
  from offshore_statement s join lines h on h.line='ASSET ALLOCATION' and h.n<s.line+600
  join lines c on c.n between h.n+1 and h.n+4 and c.line='Market Value Percentage'
  join lines t on t.n between c.n+1 and c.n+10 and t.line='TOTAL VALUE $'||s.closing||' 100.00%'
),
offshore_amounts as (
  select year,month,as_of,total_line as n,'offshore_statement_total_value' as metric,closing as amount
  from offshore_allocations
  union all
  select s.year,s.month,s.as_of,l.n,b.metric,a[1]
  from offshore_allocations s join lines l on l.n between s.section+2 and s.total_line-1
  cross join (values ('Cash','offshore_cash_availability'),
    ('Fixed Income & Preferreds','offshore_fixed_income_and_preferreds')) b(label,metric)
  cross join lateral regexp_match(l.line,'^'||b.label||
    ' [$]?((?:[0-9]{1,3}(?:,[0-9]{3})+|[0-9]+)[.][0-9]{2}) [0-9]{1,3}[.][0-9]{2}%?$') a
  where length(a[1])<=24
  union all
  select s.year,s.month,s.as_of,l.n,'offshore_mutual_funds',a[1]
  from offshore_allocations s
  join lines p on p.n between s.total_line+1 and s.total_line+100 and p.line='Last Period'
  join lines c on c.n=p.n+2 and c.line='This Period'
  join lines t on t.n between c.n+1 and c.n+20
    and t.line~'^TOTAL VALUE [$][0-9,.]+ [$][0-9,.]+$' and right(t.line,length(s.closing)+2)=' $'||s.closing
  join lines l on l.n between c.n+1 and t.n-1
  cross join lateral regexp_match(l.line,
    '^Mutual Funds [$]?[0-9,.]+ [$]?((?:[0-9]{1,3}(?:,[0-9]{3})+|[0-9]+)[.][0-9]{2})$') a
  where length(a[1])<=24
),
offshore_facts as (
  select 'position',year,month,as_of,null::numeric,metric,min(n),'USD',min(replace(amount,',','')::numeric)
  from offshore_amounts
  group by year,month,as_of,metric
  having count(distinct amount)=1
),
consolidated_labels(label,currency,metric) as (values
  ('Patrimônio Consolidado Brasil (BRL)','BRL','consolidated_wealth'),
  ('Patrimônio Consolidado OffShore (USD)','USD','consolidated_wealth'),
  ('Patrimônio Líquido Brasil (BRL)','BRL','net_worth'),
  ('Patrimônio Líquido OffShore (USD)','USD','net_worth')
),
consolidated_facts as (
  select 'position',c.year,c.month,null::date,
    1000000::numeric/power(10::numeric,length(split_part(a[1],',',2))),
    m.metric,v.n,m.currency,replace(a[1],',','.')::numeric*1000000
  from consolidated_context c cross join consolidated_labels m
  join lines l on l.n between c.n+2 and c.n+20 and lower(l.line)=lower(m.label)
  join lines v on v.n=l.n+1
  cross join lateral regexp_match(v.line, '^(-?[0-9]{1,6},[0-9]{1,3}) Mi$') a
  where a[1] is not null
),
statement_totals as (
  select 'investment_consolidated_balance' as metric, v.n as line,
    (m[1])::int as day,replace(replace(a[1],'.',''),',','.')::numeric as amount
  from lines h
  join lines l on l.n=h.n+1 and l.line~*'^0[0-9][.] investimentos$'
  join lines v on v.n=h.n+2
  cross join lateral regexp_match(h.line,
    '^saldo consolidado em (0[1-9]|[12][0-9]|3[01])/'||lpad(p_month::text,2,'0')||'/'||right(p_year::text,2)||'$','i') m
  cross join lateral regexp_match(v.line,'^R[$] (-?(?:[0-9]{1,3}(?:[.][0-9]{3})+|[0-9]+),[0-9]{2})$') a
  where m[1] is not null and length(a[1])<=24
    and exists(select 1 from lines d where d.n between h.n+4 and h.n+30
      and d.line~*'^o saldo consolidado [ée] a soma do saldo bruto para previd[eê]ncia privada')
  union all
  select 'cash_and_automatic_investments_balance', v.n,
    (m[1])::int,replace(replace(a[1],'.',''),',','.')::numeric
  from lines h
  join lines l on l.n=h.n+1 and l.line~*'^0[0-9][.] conta corrente e aplica[cç][oõ]es autom[aá]ticas$'
  join lines v on v.n=h.n+2
  cross join lateral regexp_match(h.line,
    '^saldo em [0-9]{2}/[0-9]{2}/[0-9]{2} saldo em (0[1-9]|[12][0-9]|3[01])/'||lpad(p_month::text,2,'0')||'/'||right(p_year::text,2)||'$','i') m
  cross join lateral regexp_match(v.line,'^R[$] -?(?:[0-9]{1,3}(?:[.][0-9]{3})+|[0-9]+),[0-9]{2} R[$] (-?(?:[0-9]{1,3}(?:[.][0-9]{3})+|[0-9]+),[0-9]{2})$') a
  where m[1] is not null and length(a[1])<=24
),
statement_facts as (
  select 'position' as period_kind,p_year as year,p_month as month,
    make_date(p_year,p_month,1)+(min(day)-1) as as_of,null::numeric as display_unit,
    metric,min(line) as n,'BRL' as currency,min(amount) as amount
  from statement_totals
  where p_year between 2000 and 2099 and p_month between 1 and 12
    and day<=extract(day from make_date(p_year,p_month,1)+interval '1 month - 1 day')
    and exists(select 1 from lines h where h.n <= 8 and h.line~*'^extrato mensal$')
  group by metric
  having count(distinct (day,amount))=1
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
  union all select * from statement_facts
  union all select * from offshore_facts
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
