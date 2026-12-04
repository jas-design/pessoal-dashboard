-- Staging candidate. The marked SELECT is also executed read-only against the private corpus.
create function public.document_mvp_evaluate_text(
 p_text text,p_extension text,p_unit text,p_year integer,p_month integer
) returns jsonb language sql immutable security invoker set search_path='' as $$
-- BEGIN TEMPLATE
with template as (
  select case
    when p_extension in ('xlsx','xls','csv') then 'spreadsheet_original'
    when p_extension is distinct from 'pdf' or left(ltrim(coalesce(p_text,'')),1) in ('{','[') then 'unsupported_text_format'
    when p_unit is null or p_year is null or p_year not between 2000 and 2099 then 'unknown_scope'
    when p_unit='FSC PF' and p_text ~* '(extrato|relat[oó]rio)' and p_text ~* '(investimentos|renda fixa|carteira)' then 'investment_statement'
    when p_text ~* 'demonstra[cç][aã]o do resultado' then 'monthly_income_statement'
    when p_text ~* 'balan[cç]o patrimonial' then 'balance_sheet'
    when p_text ~* 'informe de rendimentos' then 'annual_income_statement'
    else 'unknown_template' end as kind
), lines as (
  select t.kind,l.n,lower(regexp_replace(btrim(l.line, chr(13)||chr(9)||' '),'[[:blank:]]+',' ','g')) as line
  from template t cross join lateral regexp_split_to_table(p_text,chr(10)) with ordinality l(line,n)
  where t.kind in ('investment_statement','monthly_income_statement','balance_sheet','annual_income_statement')
), context as (
  select kind,
    bool_or(p_month between 1 and 12 and line ~
      ('^(compet[eê]ncia|m[eê]s de refer[eê]ncia|per[ií]odo de refer[eê]ncia)[: ]*'
         || lpad(p_month::text,2,'0') || '[/.-]' || p_year || '$')) as monthly,
    bool_or(p_month between 1 and 12 and line ~
      ('^(saldo bruto|posi[cç][aã]o em|data de refer[eê]ncia|encerramento em)[: ]+'
         || '(0[1-9]|[12][0-9]|3[01])/' || lpad(p_month::text,2,'0') || '/('
         || p_year || '|' || right(p_year::text,2) || ')$')) as position,
    bool_or(line ~ ('^ano[- ]calend[aá]rio[: -]*' || p_year || '$')) as annual,
    bool_or(line ~ '(acumulado|compara[cç][aã]o de exerc[ií]cios)') as cumulative
  from lines group by kind
), tags(kind,label,metric) as (values
  ('investment_statement','saldo bruto','investment_gross_balance'),
  ('monthly_income_statement','receita l[ií]quida','net_revenue'),
  ('monthly_income_statement','despesas totais','total_expense'),
  ('monthly_income_statement','resultado l[ií]quido','net_result'),
  ('monthly_income_statement','saldo de caixa','cash_balance'),
  ('balance_sheet','patrim[oô]nio l[ií]quido','equity'),
  ('annual_income_statement','total de rendimentos tribut[aá]veis','taxable_income'),
  ('annual_income_statement','imposto retido','tax_withheld')
), matching as (
  select t.metric,l.n,
    (regexp_match(l.line,'^(?:'||t.label||')[: ]+r[$] *(-?(?:[0-9]{1,3}(?:[.][0-9]{3})+|[0-9]+),[0-9]{2})$'))[1] as amount
  from lines l join tags t using(kind) join context c using(kind)
  where (l.kind in ('investment_statement','balance_sheet') and c.position)
     or (l.kind='monthly_income_statement' and c.monthly and not c.cumulative)
     or (l.kind='annual_income_statement' and c.annual and p_month is null)
), equity_headers as materialized (
  select n from lines where kind='investment_statement'
    and line ~ '^a[cç][aã]o nome quantidade cota[cç][aã]o saldo bruto r[$]$'
), equity_dates as materialized (
  select n,(regexp_match(line,'^saldo bruto ([0-9]{2})/'))[1]::int as day
  from lines where kind='investment_statement' and p_month between 1 and 12
    and line ~ ('^saldo bruto (0[1-9]|[12][0-9]|3[01])/'||lpad(p_month::text,2,'0')||
      '/('||p_year||'|'||right(p_year::text,2)||')$')
), equity_totals as materialized (
  select n,(regexp_match(line,'^total (-?(?:[0-9]{1,3}(?:[.][0-9]{3})+|[0-9]+),[0-9]{2})$'))[1] as amount
  from lines where kind='investment_statement' and line like 'total %'
), equity_position as (
  -- Observed monthly statement: date line, exact BRL equity header and a single-column subtotal.
  select 'investment_equity_gross_subtotal' as metric, subtotal.n,
    subtotal.amount, h.n as header_line, dt.n as date_line, dt.day
  from equity_headers h join equity_dates dt on dt.n between h.n-5 and h.n-1
  join equity_totals subtotal on subtotal.n between h.n+2 and h.n+20
  where subtotal.amount is not null
    and exists(select 1 from lines s where s.n between h.n-9 and dt.n-1 and s.line='investimentos |')
    and not exists(select 1 from lines s where s.n>h.n and s.n<subtotal.n
      and s.line ~ '^(extrato mensal|investimentos [|]|total )')
), all_values as (
  select metric,n,amount,null::bigint as header_line,null::bigint as date_line,null::date as as_of from matching
  union all
  select metric,n,amount,header_line,date_line,make_date(p_year,p_month,1)+(day-1)
  from equity_position
  where amount is not null and extract(month from make_date(p_year,p_month,1)+(day-1))=p_month
), unique_values as (
  select metric,min(n) as line,min(amount) as amount,min(header_line) as header_line,
    min(date_line) as date_line,min(as_of) as as_of
  from all_values where amount is not null and length(amount)<=24 group by metric having count(*)=1
), facts as (
  select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('metric',metric,
    'amount',replace(replace(amount,'.',''),',','.')::numeric,'currency','BRL','line',line,
    'header_line',header_line,'date_line',date_line,'as_of',as_of)) order by metric) as data
  from unique_values
)
select jsonb_build_object('template',t.kind,
 'state',case when f.data is not null then 'candidate'
              when t.kind='spreadsheet_original' then 'requires_original'
              else 'exception' end,
 'period_kind',case when t.kind in ('investment_statement','balance_sheet') then 'position'
                    when t.kind='annual_income_statement' then 'annual'
                    when t.kind='monthly_income_statement' then 'monthly' end,
 'facts',coalesce(f.data,'[]'::jsonb))
from template t cross join facts f
-- END TEMPLATE
$$;
revoke all on function public.document_mvp_evaluate_text(text,text,text,integer,integer) from public,anon,authenticated;
grant execute on function public.document_mvp_evaluate_text(text,text,text,integer,integer) to service_role;
