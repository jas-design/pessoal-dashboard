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
         processing_status text default 'completed', provider text default 'onedrive',
         source_etag text,metadata jsonb,file_name text,extracted_text text,
         external_drive_id text default 'drive',external_file_id text default 'item',file_size bigint default 100);
      alter table public.documents enable row level security;
      create policy owner_only on public.documents for select using(owner_id=auth.uid());
      create table public.document_mvp_batch_leases(owner_id uuid,expires_at timestamptz);
      create view public.document_mvp_catalog as select id,owner_id,'P1' as priority,
          'reuse_text' as route,true as unit_bound,coalesce(metadata->>'fixture_unit','FSC PF') as unit,
          case when metadata->>'fixture_unit'='IRPF - FSC' then null else 2024 end as classified_year,
          case when metadata->>'fixture_unit'='IRPF - FSC' then null else 9 end as classified_month,
          source_etag,true as mapped_by_folder_id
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
    await db.exec("reset role; delete from public.document_mvp_batch_leases; update public.documents set provider='supabase'; set role service_role");
    assert.equal((await run()).processed,0);
    await db.exec("reset role; update public.documents set provider='onedrive'; set role service_role");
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
    const offshore = [
      'Ending Total Value (as of 9/30/24)', '$100.00',
      'CLIENT STATEMENT For the Period September 1-30, 2024',
      'Morgan Stanley Private Wealth Management, test fixture',
      'UNLESS SPECIFICALLY NOTED, ALL VALUES ARE DISPLAYED IN USD',
      'ASSET ALLOCATION', 'Market Value Percentage', 'Cash $10.00 10.00',
      'Fixed Income & Preferreds 30.00 30.00', 'TOTAL VALUE $100.00 100.00%',
      'Last Period', '', 'This Period', 'Mutual Funds 21.00 40.00', 'TOTAL VALUE $90.00 $100.00',
    ].join('\n');
    assert.deepEqual((await extract(offshore)).map(f=>[f.metric,f.amount,f.currency,f.as_of]),[
      ['offshore_cash_availability',10,'USD','2024-09-30'],
      ['offshore_fixed_income_and_preferreds',30,'USD','2024-09-30'],
      ['offshore_statement_total_value',100,'USD','2024-09-30'],
      ['offshore_mutual_funds',40,'USD','2024-09-30'],
    ]);
    assert.deepEqual(await extract(offshore.replace('DISPLAYED IN USD','DISPLAYED IN EUR')),[]);
    assert.deepEqual(await extract(offshore.replace('9/30/24','9/29/24')),[]);
    assert.deepEqual(await extract(offshore.replace('TOTAL VALUE $100.00 100.00%','TOTAL VALUE $101.00 100.00%')),[]);
    assert.equal((await extract(offshore.replace('TOTAL VALUE $90.00 $100.00','TOTAL VALUE $90.00 $101.00'))).length,3);
    const consolidated = 'Power BI Desktop\nVisão Geral\nPortfólio Consolidado Externo por Entidade (USD)\nset/24\nPortfólio Consolidado\nPatrimônio Líquido Brasil (BRL)\n1,20 Mi\nPatrimônio Líquido OffShore (USD)\n2,10 Mi';
    assert.deepEqual((await extract(consolidated)).map(x=>[x.currency,x.amount,x.display_unit]), [
      ['BRL',1200000,10000],['USD',2100000,10000]
    ]);
    const allPatrimony = consolidated + '\nPatrimônio Consolidado Brasil (BRL)\n3,1 Mi\nPatrimônio Consolidado OffShore (USD)\n4,25 Mi';
    assert.deepEqual((await extract(allPatrimony)).map(x=>[x.metric,x.currency,x.amount]), [
      ['net_worth','BRL',1200000],['net_worth','USD',2100000],
      ['consolidated_wealth','BRL',3100000],['consolidated_wealth','USD',4250000],
    ]);
    assert.equal((await extract(allPatrimony.replace('4,25 Mi','4,25'))).length, 3);
    const independent = consolidated.split('\nPatrimônio Líquido')[0] + '\nPatrimônio Consolidado OffShore (USD)\n4,25 Mi';
    assert.deepEqual((await extract(independent)).map(x=>[x.metric,x.currency,x.amount]),
      [['consolidated_wealth','USD',4250000]]);
    const balances = [
      'extrato mensal', 'saldo em 31/08/24 saldo em 30/09/24', '01. Conta Corrente e Aplicações Automáticas',
      'R$ 100,00 R$ 200,00', 'saldo consolidado em 30/09/24','02. Investimentos','R$ 300,00','Resumo',
      'O saldo consolidado é a soma do saldo bruto para previdência privada,',
    ].join('\n');
    const positions = await extract(balances+'\n'+balances);
    assert.deepEqual(positions.map(f=>[f.metric,f.amount,f.currency,f.as_of]),[
      ['cash_and_automatic_investments_balance',200,'BRL','2024-09-30'],
      ['investment_consolidated_balance',300,'BRL','2024-09-30'],
    ]);
    assert.deepEqual(await extract(balances,2024,8),[]);
    assert.equal((await extract(balances+'\n'+balances.replace('R$ 300,00','R$ 301,00'))).length,1);
    const tax = 'IMPOSTO SOBRE A RENDA - PESSOA FÍSICA\nDECLARAÇÃO DE AJUSTE ANUAL\nANO-CALENDÁRIO 2024EXERCÍCIO 2025\nIMPOSTO DEVIDO 0,00';
    assert.deepEqual((await extract(tax,null,null)).map(x=>[x.period_kind,x.year,x.amount]),[['annual',2024,0]]);
    assert.deepEqual(await extract(tax.replace('2025','2026'),null,null),[]);
    const legacyTax = [
      'IMPOSTO DE RENDA - PESSOA FÍSICA', 'Ano-Calendário 2009', 'EXERCÍCIO 2010',
      'DECLARAÇÃO DE AJUSTE ANUAL', 'Imposto devido 99,00', 'RESUMO',
      'TOTAL DE RENDIMENTOS TRIBUTÁVEIS 1.230,00', 'Imposto devido 10,00',
      'Imposto retido na fonte do titular 7,00', 'SALDO IMPOSTO A PAGAR 3,00',
    ].join('\n');
    assert.deepEqual((await extract(legacyTax,null,null)).map(x=>[x.metric,x.year,x.amount]),[
      ['taxable_income',2009,1230],['income_tax_due',2009,10],
      ['tax_withheld',2009,7],['income_tax_balance_due',2009,3],
    ]);
    assert.deepEqual(await extract(legacyTax.replace('EXERCÍCIO 2010','EXERCÍCIO 2011'),null,null),[]);
    assert.deepEqual(await extract(legacyTax.replace('RESUMO','RENDIMENTOS'),null,null),[]);
    assert.deepEqual(await extract(legacyTax.replace('IMPOSTO DE RENDA - PESSOA FÍSICA','COMPROVANTE'),null,null),[]);
    const income = 'Valores em reais\n01/01/2024 - 30/09/2024\nPeríodo:\nDEMONSTRAÇÃO DO RESULTADO DO EXERCÍCIO EM 30/09/2024\n120,00\nRECEITA LIQUIDA';
    assert.deepEqual((await extract(income)).map(x=>[x.period_kind,x.currency,x.amount]),[['cumulative','BRL',120]]);
    assert.deepEqual(await extract(income.replace('Valores em reais','')),[]);
    await db.query(`update public.documents set source_etag='v3',
      metadata='{"text_ingestion":{"source_etag":"v3"}}',extracted_text=$1 where id=$2`,[usd,doc]);
    const runFamilies = () => db.query('select public.document_mvp_process_families($1) as result',[owner]).then(r=>r.rows[0].result);
    await db.query("insert into public.document_mvp_batch_leases values($1,now()+interval '1 hour')",[owner]);
    await db.exec('set role service_role');
    assert.deepEqual(await runFamilies(),{status:'busy'});
    await db.exec("reset role; delete from public.document_mvp_batch_leases; update public.documents set provider='supabase'; set role service_role");
    assert.deepEqual(await runFamilies(),{status:'ok',processed:0,candidates:0,metrics:0});
    await db.exec("reset role; update public.documents set provider='onedrive'; set role service_role");
    assert.deepEqual(await runFamilies(),{status:'ok',processed:0,candidates:0,metrics:0});
    await db.query("reset role");
    await db.query("update public.documents set metadata=metadata||jsonb_build_object('fixture_unit','FSC Offshore')");
    await db.exec('set role service_role');
    assert.deepEqual(await runFamilies(),{status:'ok',processed:1,candidates:1,metrics:1});
    assert.equal((await runFamilies()).processed,0);
    await db.exec('reset role');
    await db.query(`update public.documents set source_etag='v4',
      metadata='{"text_ingestion":{"source_etag":"v4"}}',extracted_text=$1 where id=$2`,[balances,doc]);
    await db.exec('set role service_role');
    assert.deepEqual(await runFamilies(),{status:'ok',processed:1,candidates:1,metrics:2});
    assert.equal((await runFamilies()).processed,0);
    await db.exec('reset role');
    await db.query(`update public.documents set source_etag='v5',
      metadata='{"fixture_unit":"FSC Offshore","text_ingestion":{"source_etag":"v5"}}',extracted_text=$1 where id=$2`,[offshore,doc]);
    await db.exec('set role service_role');
    assert.deepEqual(await runFamilies(),{status:'ok',processed:1,candidates:1,metrics:4});
    assert.equal((await runFamilies()).processed,0);
    await db.exec('reset role');
    await db.query(`update public.documents set source_etag='v6',
      metadata='{"fixture_unit":"IRPF - FSC","text_ingestion":{"source_etag":"v6"}}',extracted_text=$1 where id=$2`,[legacyTax,doc]);
    await db.query(`insert into public.document_mvp_text_results
      (document_id,source_etag,parser_version,owner_id,company_id,evidence)
      values($1,'v6','mvp-text-families-v1',$2,$3,'{"state":"exception","facts":[]}')`,[doc,owner,unit]);
    await db.exec('set role service_role');
    assert.deepEqual(await runFamilies(),{status:'ok',processed:1,candidates:1,metrics:4});
    assert.equal((await runFamilies()).processed,0);
    await db.exec('reset role');
    await db.query(`update public.documents set source_etag='v7',
      metadata='{"fixture_unit":"Lábia","text_ingestion":{"source_etag":"v7"}}',extracted_text=$1 where id=$2`,
      [income.replace('Valores em reais',''),doc]);
    await db.exec('set role service_role');
    assert.deepEqual(await runFamilies(),{status:'ok',processed:1,candidates:0,metrics:0});
    const exception = (await db.query("select evidence from public.document_mvp_text_results where source_etag='v7'")).rows[0].evidence;
    assert.equal(exception.profile,'business_finance');
    assert.equal(exception.reason,'presentation_currency_or_scale_unconfirmed');
    assert.equal(exception.routing_basis,'folder_id_and_content');
    await db.exec('reset role');
    await db.query(`update public.documents set source_etag='v8',
      metadata='{"fixture_unit":"Lábia","text_ingestion":{"source_etag":"v8"}}',extracted_text=$1 where id=$2`,[income,doc]);
    await db.exec('set role service_role');
    assert.deepEqual(await runFamilies(),{status:'ok',processed:1,candidates:1,metrics:1});
    await db.exec('reset role');
    await db.query(`update public.documents set source_etag='v9',
      metadata='{"fixture_unit":"Documental","text_ingestion":{"source_etag":"v9"}}',extracted_text=$1 where id=$2`,[income,doc]);
    await db.exec('set role service_role');
    assert.deepEqual(await runFamilies(),{status:'ok',processed:0,candidates:0,metrics:0});
    await db.exec(`reset role; set role authenticated; set "request.jwt.claim.sub"='${other}'`);
    assert.equal((await db.query('select * from public.document_mvp_text_results')).rows.length,0);
    await assert.rejects(runFamilies(),/permission denied/);
    await db.exec('reset role; alter table public.document_mvp_batch_leases add column token uuid; alter table public.document_mvp_batch_leases add unique(owner_id); grant insert,update,delete on public.document_mvp_batch_leases to service_role;');
    await db.exec("create function public.document_mvp_finish_batch(uuid,uuid) returns void language sql as $$delete from public.document_mvp_batch_leases where owner_id=$1 and token=$2$$");
    await db.exec(await readFile('scripts/supabase/staging/mvp-tax-pdf-layout.sql','utf8'));
    const taxColumns = ['IMPOSTO SOBRE A RENDA - PESSOA FÍSICA','DECLARAÇÃO DE AJUSTE ANUAL',
      'ANO-CALENDÁRIO 2024EXERCÍCIO 2025','RESUMO','IMPOSTO DEVIDO','IMPOSTO A RESTITUIR','123,00'].join('\n');
    await db.query("update public.documents set source_etag='v10',metadata=$1,extracted_text=$2",
      [{fixture_unit:'Tributário',text_ingestion:{source_etag:'v10'}},taxColumns]);
    await db.query("insert into public.document_mvp_text_results(document_id,source_etag,parser_version,owner_id,company_id,evidence) values($1,'v10','mvp-text-families-v1',$2,$3,$4)",[doc,owner,unit,{state:'exception',reason:'unsupported_layout_or_missing_evidence',facts:[]}]);
    await db.exec('set role service_role');
    const claimTax = () => db.query('select public.document_mvp_begin_tax_layout($1) result',[owner]).then(r=>r.rows[0].result);
    const completeTax = (claim, payload) => db.query('select public.document_mvp_complete_tax_layout($1,$2,$3,$4,$5) result',
      [owner,claim.token,doc,'v10',payload]).then(r=>r.rows[0].result);
    const firstTax=await claimTax();
    assert.equal(firstTax.status,'claimed');
    assert.equal((await claimTax()).status,'busy');
    assert.equal((await completeTax(firstTax,null)).status,'structured_source_or_worker_unavailable');
    const currentTax=await claimTax();
    const taxPayload={metadata:{text_format:'pdf-positioned-tax-v1',sha256:'a'.repeat(64)},
      tax_evidence:{year:2024,exercise:2025,currency:'BRL',currency_reference:{label:'Valores em Reais',page:1,line:3},
        facts:[{metric:'tax_refund',source_label:'Imposto a restituir',source_decimal:'123,00',page:2,line:10,boxes:[[1,2,3,4],[10,2,12,4]]}]}};
    assert.deepEqual(await completeTax(currentTax,taxPayload),{status:'ok',documents:1,facts:1});
    assert.equal((await claimTax()).status,'no_eligible_document');
    await db.exec(`reset role; update public.documents set source_etag='v2'; set role authenticated;
      set "request.jwt.claim.sub"='${owner}'`);
    assert.equal((await db.query('select * from public.document_mvp_text_results')).rows.length,0);
  } finally { await db.close(); }
});
