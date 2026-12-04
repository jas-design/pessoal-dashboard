import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
const { PGlite } = await import(process.env.PGLITE_MODULE || '@electric-sql/pglite');
const owner='10000000-0000-4000-8000-000000000001', other='10000000-0000-4000-8000-000000000002';
const unit='10000000-0000-4000-8000-000000000003', doc='10000000-0000-4000-8000-000000000004';
const evidence = ['Extrato mensal','Investimentos |','Ações','saldo bruto 30/09/24',
  '', 'ação nome quantidade cotação saldo bruto R$', 'ABCD3 1 100,00', 'total 100,00'].join('\n');

test('Rota A registra um subtotal delimitado, protege versões e avança sem duplicar', async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role bypassrls;
      create schema auth;
      grant usage on schema auth to authenticated,service_role;
      create function auth.uid() returns uuid language sql stable as
        $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
      create table public.documents(id uuid primary key,owner_id uuid,company_id uuid,is_deleted boolean default false,
         processing_status text default 'completed',
         source_etag text,metadata jsonb,file_name text,extracted_text text);
      alter table public.documents enable row level security;
      create policy owner_only on public.documents for select using(owner_id=auth.uid());
      create table public.document_mvp_batch_leases(owner_id uuid,expires_at timestamptz);
      create view public.document_mvp_catalog as select id,owner_id,'P1' as priority,
          'reuse_text' as route,true as unit_bound,'FSC PF' as unit,2024 as classified_year,9 as classified_month
        from public.documents;
      grant select on public.documents to authenticated,service_role;
      grant update on public.documents to service_role;
      grant select on public.document_mvp_catalog,public.document_mvp_batch_leases to service_role;
    `);
    await db.query(`insert into public.documents(id,owner_id,company_id,source_etag,metadata,file_name,extracted_text)
      values($1,$2,$3,'v1','{"text_ingestion":{"source_etag":"v1"}}','extrato.pdf',$4)`,[doc,owner,unit,evidence]);
    await db.exec(await readFile('scripts/supabase/staging/mvp-day2-text-template.sql','utf8'));
    await db.exec(await readFile('scripts/supabase/staging/mvp-day2-text-route.sql','utf8'));
    const parse = (value,month=9,ext='pdf') => db.query(
      'select public.document_mvp_evaluate_text($1,$2,$3,2024,$4) as result',[value,ext,'FSC PF',month])
      .then(r => r.rows[0].result);
    const parsed = await parse(evidence);
    assert.deepEqual(parsed.facts,[{metric:'investment_equity_gross_subtotal',amount:100,currency:'BRL',
      line:8,header_line:6,date_line:4,as_of:'2024-09-30'}]);
    assert.equal((await parse(evidence,8)).state,'exception');
    assert.equal((await parse(evidence.replace('saldo bruto R$','saldo bruto US$'))).state,'exception');
    assert.equal((await parse(evidence.replace('30/09/24','31/09/24'))).state,'exception');
    assert.equal((await parse('extrato mensal\n1.400,00')).state,'exception');
    assert.equal((await parse(evidence,9,'xlsx')).state,'requires_original');
    await db.query("insert into public.document_mvp_batch_leases values($1,now()+interval '1 hour')",[owner]);
    const run = () => db.query('select public.document_mvp_process_text($1,10,array[$2::uuid]) as result',[owner,doc])
      .then(r=>r.rows[0].result);
    await db.exec('set role service_role');
    assert.deepEqual(await run(),{status:'busy'});
    await db.exec('reset role; delete from public.document_mvp_batch_leases; set role service_role');
    assert.deepEqual(await run(),{status:'completed',processed:1,candidates:1,requires_original:0,exceptions:0});
    assert.equal((await run()).processed,0);
    await db.exec(`reset role; set role authenticated; set "request.jwt.claim.sub"='${owner}'`);
    assert.equal((await db.query('select * from public.document_mvp_text_results')).rows.length,1);
    await assert.rejects(run(),/permission denied/);
    await db.exec(`set "request.jwt.claim.sub"='${other}'`);
    assert.equal((await db.query('select * from public.document_mvp_text_results')).rows.length,0);
    await db.exec('reset role; create table public.companies(id uuid, owner_id uuid, name text); grant select on public.companies to service_role;');
    await db.exec(await readFile('scripts/supabase/staging/mvp-content-family-evaluator.sql','utf8'));
    await db.exec(await readFile('scripts/supabase/staging/mvp-content-family-batch.sql','utf8'));
    const extract = (text, year=2024, month=9) => db.query(
      'select public.document_mvp_evaluate_families($1,$2,$3) as facts',[text,year,month]
    ).then(r=>r.rows[0].facts);
    const usd = 'Monthly Account StatementSeptember 1, 2024 - September 30, 2024In US Dollars\nTotal Account Value:\n\n100.00';
    assert.deepEqual(await extract(usd),[{metric:'investment_account_value',amount:100,currency:'USD',
      year:2024,month:9,as_of:'2024-09-30',line:4,period_kind:'position'}]);
    assert.deepEqual(await extract(usd,2024,8),[]);
    assert.deepEqual(await extract(usd.replace('30,','31,')),[]);
    assert.deepEqual(await extract(usd.replace('US Dollars','euros')),[]);
    const consolidated = 'Power BI Desktop\nVisão Geral\nPortfólio Consolidado Externo por Entidade (USD)\nset/24\nPortfólio Consolidado\nPatrimônio Líquido Brasil (BRL)\n1,20 Mi\nPatrimônio Líquido OffShore (USD)\n2,10 Mi';
    assert.deepEqual((await extract(consolidated)).map(x=>[x.currency,x.amount,x.display_unit]), [
      ['BRL',1200000,10000],['USD',2100000,10000]
    ]);
    const tax = 'IMPOSTO SOBRE A RENDA - PESSOA FÍSICA\nDECLARAÇÃO DE AJUSTE ANUAL\nANO-CALENDÁRIO 2024EXERCÍCIO 2025\nIMPOSTO DEVIDO 0,00';
    assert.deepEqual((await extract(tax,null,null)).map(x=>[x.period_kind,x.year,x.amount]),[['annual',2024,0]]);
    assert.deepEqual(await extract(tax.replace('2025','2026'),null,null),[]);
    const income = 'Valores em reais\n01/01/2024 - 30/09/2024\nPeríodo:\nDEMONSTRAÇÃO DO RESULTADO DO EXERCÍCIO EM 30/09/2024\n120,00\nRECEITA LIQUIDA';
    assert.deepEqual((await extract(income)).map(x=>[x.period_kind,x.currency,x.amount]),[['cumulative','BRL',120]]);
    assert.deepEqual(await extract(income.replace('Valores em reais','')),[]);
    await db.query(`update public.documents set source_etag='v3',
      metadata='{"text_ingestion":{"source_etag":"v3"}}',extracted_text=$1 where id=$2`,[usd,doc]);
    const runFamilies = () => db.query('select public.document_mvp_process_families($1) as result',[owner]).then(r=>r.rows[0].result);
    await db.query("insert into public.document_mvp_batch_leases values($1,now()+interval '1 hour')",[owner]);
    await db.exec('set role service_role');
    assert.deepEqual(await runFamilies(),{status:'busy'});
    await db.exec('reset role; delete from public.document_mvp_batch_leases; set role service_role');
    assert.deepEqual(await runFamilies(),{status:'ok',processed:1,candidates:1,metrics:1});
    assert.equal((await runFamilies()).processed,0);
    await db.exec(`reset role; set role authenticated; set "request.jwt.claim.sub"='${other}'`);
    assert.equal((await db.query('select * from public.document_mvp_text_results')).rows.length,0);
    await assert.rejects(runFamilies(),/permission denied/);
    await db.exec(`reset role; update public.documents set source_etag='v2'; set role authenticated;
      set "request.jwt.claim.sub"='${owner}'`);
    assert.equal((await db.query('select * from public.document_mvp_text_results')).rows.length,0);
  } finally { await db.close(); }
});
