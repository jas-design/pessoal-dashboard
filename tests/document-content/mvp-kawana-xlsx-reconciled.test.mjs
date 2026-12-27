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
      create table public.document_content_jobs(document_id uuid,owner_id uuid,source_etag text,
        kind text,status text,execution_id text);
      create table public.document_mvp_text_results(document_id uuid,source_etag text,parser_version text,owner_id uuid,
        company_id uuid,period_year integer,period_month integer,evidence jsonb,
        primary key(document_id,source_etag,parser_version));
      create table public.document_mvp_catalog(id uuid,owner_id uuid,source_etag text,unit text,unit_bound boolean,
        priority text,route text,classified_year integer,classified_month integer);
      grant select on public.companies,public.documents,public.document_mvp_batch_leases,public.document_mvp_text_results,
        public.document_mvp_catalog,public.document_content_jobs to service_role;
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

    await db.exec('reset role');
    const migration = await readFile(new URL('../../supabase/migrations/20261226193652_kawana_xlsx_history_2024.sql', import.meta.url), 'utf8');
    await db.exec(migration);
    await db.exec(await readFile(new URL('../../supabase/migrations/20261226193954_kawana_xlsx_history_2024_revenue_label.sql', import.meta.url), 'utf8'));
    for (const [suffix, month, column, priorDate, jobVersion] of [
      ['2',12,'N','30/11/2024','v1'],
      ['3',11,'M','31/10/2024','old'],
      ['4',10,'L','30/09/2024','v1'],
    ]) {
      const id = `10000000-0000-4000-8000-00000000000${suffix}`;
      const period = `2024-${month}-01 00:00:00`;
      const cells = fixture()
        .replaceAll('2025-01-01 00:00:00',period)
        .replaceAll('"cell":"C','"cell":"'+column)
        .replace('31/12/2024',priorDate)
        .replace('"value":"RECEITAS"','"value":"Receita"')
        .replace('"value":-6','"value":-5')
        .replace('"value":70', suffix==='4' ? '"value":71' : '"value":70');
      const ingestion = { text_ingestion: { ...metadata.text_ingestion, execution_id: 'worker-test' } };
      await db.query(`insert into public.documents values($1,$2,$3,'v1',$4,'onedrive',false,'completed',$5,$6)`,
        [id,owner,company,`${month}.2024 Relatório Gerencial Kawana.xlsx`,ingestion,cells]);
      await db.query(`insert into public.document_mvp_catalog values($1,$2,'v1','Kawana',true,'P1','reuse_text',2024,$3)`,[id,owner,month]);
      await db.query(`insert into public.document_content_jobs values($1,$2,$3,'xlsx','extracted','worker-test')`,[id,owner,jobVersion]);
    }
    await db.exec('set role service_role');
    assert.deepEqual(await call(),{status:'ok',processed:1,candidates:1,metrics:3,categories:0});
    assert.deepEqual(await call(),{status:'ok',processed:0,candidates:0,metrics:0,categories:0});
    const historical = (await db.query('select period_month,evidence from public.document_mvp_text_results where period_year=2024')).rows;
    assert.equal(historical[0].period_month,12);
    assert.deepEqual(historical[0].evidence.expense_categories,[]);
    assert.equal(historical[0].evidence.reconciliation.category_status,'not_reconciled');
    assert.equal(historical[0].evidence.reconciliation.category_total,null);

    await db.exec('reset role');
    await db.exec(await readFile(new URL('../../supabase/migrations/20261227164113_kawana_xlsx_compact_2024.sql', import.meta.url), 'utf8'));
    for (const [suffix, month, col] of [['5',1,'C'],['6',6,'H']]) {
      const id = `10000000-0000-4000-8000-00000000000${suffix}`;
      const mm = String(month).padStart(2,'0');
      const combined = 'RECEITAS X DESPESAS KWN';
      const detail = 'DESPESAS KWN';
      const compact = fixture().split('\n').map(line => JSON.parse(line)).filter(row => !row.at.sheet.startsWith('Itaú'));
      for (const row of compact) {
        const addr = row.at.cell;
        if (addr.startsWith('C')) row.at.cell = col+addr.slice(1);
        if (row.at.type==='d') row.value = `2024-${mm}-01 00:00:00`;
        if (row.at.sheet===combined && addr==='A20') row.value = 'Receita';
        if (row.at.sheet===combined && addr==='C17') row.value = -3;
        if (month===6) {
          const formula = row.at.sheet===combined && addr==='C8' ? '=SUM(H9:H18)'
            : row.at.sheet===combined && addr==='C6' ? '=H8+H20'
            : row.at.sheet===detail && addr==='C6' ? '=H8+H12+H27+H31+H39+H53+H58+H86+H92+H97' : null;
          if (formula) { row.at.type = 'f'; row.value = formula; }
        }
      }
      const lines = compact.map(row => JSON.stringify(row));
      lines.push(cell(combined,'A18','s','VEÍCULOS'),cell(combined,`${col}18`,'n',-3));
      if (month===6) {
        for (const row of [8,12,27,31,53,58,86,92,97,41]) lines.push(cell(detail,'H'+row,'n',-3));
        lines.push(cell(detail,'H39','f','=SUM(H40:H51)'));
      }
      const ingestion = { text_ingestion: { ...metadata.text_ingestion, execution_id:'worker-compact',
        sheets:['Capa Relatório2','RESUMO KWM','ATIVOS KWN',combined,'RECEITAS KWN',detail] } };
      await db.query(`insert into public.documents values($1,$2,$3,'v1',$4,'onedrive',false,'completed',$5,$6)`,
        [id,owner,company,`${mm}.2024 Relatório Gerencial Kawana.xlsx`,ingestion,lines.join('\n')]);
      await db.query(`insert into public.document_mvp_catalog values($1,$2,'v1','Kawana',true,'P1','reuse_text',2024,$3)`,[id,owner,month]);
      await db.query(`insert into public.document_content_jobs values($1,$2,'v1','xlsx','extracted','worker-compact')`,[id,owner]);
    }
    await db.exec('set role service_role');
    assert.deepEqual(await call(),{status:'ok',processed:2,candidates:2,metrics:6,categories:20});
    assert.deepEqual(await call(),{status:'ok',processed:0,candidates:0,metrics:0,categories:0});
    const recovered = (await db.query('select evidence from public.document_mvp_text_results where period_year=2024 and period_month=6')).rows[0].evidence;
    assert.equal(recovered.derived_formula,true);
    assert.deepEqual(recovered.facts.map(f=>f.amount),[100,30,70]);
    assert.equal(recovered.expense_categories.at(-1).category,'VEÍCULOS');
    await db.exec('reset role; set role authenticated');
    await assert.rejects(call(),/permission denied/);
  } finally { await db.close(); }
});
