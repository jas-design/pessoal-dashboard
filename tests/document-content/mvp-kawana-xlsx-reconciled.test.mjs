import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
const { PGlite } = await import(process.env.PGLITE_MODULE || '@electric-sql/pglite');

const sql = name => readFile(new URL(`../../scripts/supabase/staging/${name}.sql`, import.meta.url), 'utf8');
const owner='853de8e7-8bce-412b-8a6b-a11a12d3efff';
const company='468978dd-6ffa-440e-9465-df966ba093ee';
const document='10000000-0000-4000-8000-000000000001';

function cell(sheet, address, type, value) {
  return JSON.stringify({ at: { sheet, cell: address, type }, value });
}

function fixture() {
  const rows = [
    cell('RECEITAS X DESPESAS KWN','C4','d','2025-01-01 00:00:00'),
    cell('RECEITAS X DESPESAS KWN','A6','s','Resultado'),cell('RECEITAS X DESPESAS KWN','C6','n',70),
    cell('RECEITAS X DESPESAS KWN','A8','s','Despesa'),cell('RECEITAS X DESPESAS KWN','C8','n',-30),
    cell('RECEITAS X DESPESAS KWN','A20','s','RECEITAS'),cell('RECEITAS X DESPESAS KWN','C20','n',100),
    cell('RECEITAS KWN','C4','d','2025-01-01 00:00:00'),cell('RECEITAS KWN','C6','n',100),
    cell('DESPESAS KWN','C4','d','2025-01-01 00:00:00'),cell('DESPESAS KWN','C6','n',-30),
    cell('Itaú Apl Kawana ','J4','s','Saldo'),cell('Itaú Apl Kawana ','B5','s','Saldo até 31/12/2024'),
  ];
  for (let row=9;row<=17;row++) {
    rows.push(cell('RECEITAS X DESPESAS KWN',`A${row}`,'s',`Categoria ${row}`));
    rows.push(cell('RECEITAS X DESPESAS KWN',`C${row}`,'n',row===17?-6:-3));
  }
  return rows.join('\n');
}

test('persiste três indicadores e categorias conciliadas sem duplicar', async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role bypassrls;
      create table public.companies(id uuid,owner_id uuid,name text,is_active boolean);
      create table public.documents(id uuid primary key,owner_id uuid,company_id uuid,source_etag text,file_name text,
        provider text,is_deleted boolean,processing_status text,metadata jsonb,extracted_text text);
      create table public.document_mvp_batch_leases(owner_id uuid,expires_at timestamptz);
      create table public.document_mvp_text_results(document_id uuid,source_etag text,parser_version text,owner_id uuid,
        company_id uuid,period_year integer,period_month integer,evidence jsonb,
        primary key(document_id,source_etag,parser_version));
      create table public.document_mvp_catalog(id uuid,owner_id uuid,source_etag text,unit text,unit_bound boolean,
        priority text,route text,classified_year integer,classified_month integer);
      grant select on public.companies,public.documents,public.document_mvp_batch_leases,public.document_mvp_text_results,
        public.document_mvp_catalog to service_role;
      grant update on public.documents to service_role;
      grant insert on public.document_mvp_text_results to service_role;
    `);
    const metadata={text_ingestion:{kind:'xlsx',version:'13c-v1',source_etag:'v1',sha256:'a'.repeat(64),
      sheets:['RESUMO KWM','RECEITAS X DESPESAS KWN','RECEITAS KWN','DESPESAS KWN','Itaú Apl Kawana ']}};
    await db.query('insert into public.companies values($1,$2,$3,true)',[company,owner,'Kawana']);
    await db.query(`insert into public.documents values($1,$2,$3,'v1','01.2025 Relatório Gerencial Kawana.xlsx',
      'onedrive',false,'completed',$4,$5)`,[document,owner,company,metadata,fixture()]);
    await db.query(`insert into public.document_mvp_catalog values($1,$2,'v1','Kawana',true,'P1','reuse_text',2025,1)`,[document,owner]);
    await db.exec(await sql('mvp-kawana-xlsx-reconciled-v1'));
    const call=()=>db.query('select public.document_mvp_process_kawana_xlsx_reconciled($1,6) result',[owner]).then(r=>r.rows[0].result);
    await db.exec('set role service_role');
    assert.deepEqual(await call(),{status:'ok',processed:1,candidates:1,metrics:3,categories:9});
    assert.deepEqual(await call(),{status:'ok',processed:0,candidates:0,metrics:0,categories:0});
    const evidence=(await db.query('select evidence from public.document_mvp_text_results')).rows[0].evidence;
    assert.deepEqual(evidence.facts.map(f=>[f.metric,f.amount]),[['revenue',100],['expense',30],['net_result',70]]);
    assert.equal(evidence.expense_categories.length,9);
    assert.equal(evidence.reconciliation.category_total,30);
    await db.exec('reset role; set role authenticated');
    await assert.rejects(call(),/permission denied/);
  } finally { await db.close(); }
});
