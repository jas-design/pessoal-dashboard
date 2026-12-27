import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
const { PGlite } = await import(process.env.PGLITE_MODULE || '@electric-sql/pglite');
const owner='10000000-0000-4000-8000-000000000001';
const company='10000000-0000-4000-8000-000000000002';
const ids=['10000000-0000-4000-8000-000000000003','10000000-0000-4000-8000-000000000004','10000000-0000-4000-8000-000000000005'];
const read = path => readFile('scripts/supabase/staging/'+path,'utf8');
const income = year => `Valores em reais\n01/01/${year} - 30/09/${year}\nPeríodo:\nDEMONSTRAÇÃO DO RESULTADO DO EXERCÍCIO EM 30/09/${year}\n120,00\nRECEITA LIQUIDA`;

test('V3: prioridade recente e relatório principal, duplicidade, revisão e autorização', async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role bypassrls;
      create table public.companies(id uuid,owner_id uuid,name text);
      create table public.documents(id uuid primary key,owner_id uuid,company_id uuid,is_deleted boolean default false,
        processing_status text default 'completed',provider text default 'onedrive',source_etag text,metadata jsonb,
        file_name text,extracted_text text);
      create table public.document_mvp_batch_leases(owner_id uuid,expires_at timestamptz);
      create table public.document_mvp_text_results(document_id uuid,source_etag text,parser_version text,owner_id uuid,
        company_id uuid,period_year integer,period_month integer,evidence jsonb,
        primary key(document_id,source_etag,parser_version));
      create view public.document_mvp_catalog as
        select id,owner_id,source_etag,'Kawana'::text as unit,(metadata->>'fixture_year')::int as classified_year,
        9 as classified_month,'P1'::text as priority,true as mapped_by_folder_id,true as unit_bound,
        'reuse_text'::text as route from public.documents;
      grant select,update on public.documents to service_role;
      grant select on public.companies,public.document_mvp_catalog,public.document_mvp_batch_leases to service_role;
      grant select,insert on public.document_mvp_text_results to service_role;
    `);
    await db.exec(await read('mvp-day2-text-template.sql'));
    await db.exec(await read('mvp-content-family-evaluator.sql'));
    await db.exec(await read('mvp-content-family-batch.sql'));
    // The production hash guard applies only to the precise deployed PostgreSQL definition.
    const sql=await read('mvp-template-v3.sql');
    const offset=sql.indexOf('-- FABIO template V3:');
    assert.ok(offset>=0);
    await db.exec(sql.slice(offset));
    for (const [i,year,name,extra] of [[0,2024,'Relatório gerencial.pdf',''],[1,2025,'planilha complementar.pdf','\nNota'],[2,2025,'Relatório gerencial.pdf','']]) {
      await db.query(`insert into public.documents(id,owner_id,company_id,source_etag,metadata,file_name,extracted_text)
         values($1,$2,$3,'v1',$4,$5,$6)`,[ids[i],owner,company,{fixture_year:year,text_ingestion:{source_etag:'v1'}},name,income(year)+extra]);
    }
    const run = () => db.query('select public.document_mvp_process_families($1,1) result',[owner]).then(r=>r.rows[0].result);
    await db.exec('set role service_role');
    assert.equal((await db.query('select * from public.document_mvp_extraction_templates_v3()')).rows.length,7);
    assert.deepEqual(await run(),{status:'ok',processed:1,candidates:1,metrics:1});
    let results=(await db.query('select document_id,evidence from public.document_mvp_text_results')).rows;
    assert.equal(results[0].document_id,ids[2]);
    assert.equal(results[0].evidence.template_version,'v3.0');
    assert.equal(results[0].evidence.source_priority,0);
    assert.deepEqual(await run(),{status:'ok',processed:1,candidates:0,metrics:0});
    assert.deepEqual(await run(),{status:'ok',processed:1,candidates:1,metrics:1});
    assert.deepEqual(await run(),{status:'ok',processed:0,candidates:0,metrics:0});
    results=(await db.query("select document_id from public.document_mvp_text_results where evidence->>'state'='candidate' order by document_id")).rows;
    assert.deepEqual(results.map(r=>r.document_id),[ids[0],ids[2]]);
    await db.exec('reset role; set role authenticated');
    await assert.rejects(db.query('select * from public.document_mvp_extraction_templates_v3()'),/permission denied/);
    await assert.rejects(run(),/permission denied/);
  } finally { await db.close(); }
});
