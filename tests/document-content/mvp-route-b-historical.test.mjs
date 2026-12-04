import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';

const { PGlite } = await import(process.env.PGLITE_MODULE || '@electric-sql/pglite');
const owner = '10000000-0000-4000-8000-000000000001';
const outsider = '10000000-0000-4000-8000-000000000002';
const company = '10000000-0000-4000-8000-000000000003';
const document = '10000000-0000-4000-8000-000000000004';
const sha = 'a'.repeat(64);
const sql = name => readFile(`scripts/supabase/staging/${name}.sql`, 'utf8');

test('Rota B exige ETag admitida, lease exclusivo e evidência versionada, com isolamento e rollback', async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role bypassrls;
      create schema auth;
      grant usage on schema auth to authenticated,service_role;
      create function auth.uid() returns uuid language sql stable as
        $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
      create table public.companies(id uuid primary key, owner_id uuid, name text, is_active boolean);
      create table public.documents(id uuid primary key,owner_id uuid,company_id uuid,is_deleted boolean default false,
        processing_status text default 'completed', source_etag text,metadata jsonb,file_name text,extracted_text text,
        provider text,file_size integer,external_drive_id text,external_file_id text);
      alter table public.documents enable row level security;
      create policy owner_only on public.documents for select using (owner_id=auth.uid());
      create table public.document_content_jobs (document_id uuid, source_etag text, attempts integer,
        owner_id uuid, status text, kind text, execution_id text);
      create table public.financial_extracted_rows (document_id uuid);
      create view public.document_mvp_catalog as select id,owner_id,'P1' as priority,'reuse_text' as route,
        true as unit_bound,'Outra unidade' as unit,2024 as classified_year,9 as classified_month from public.documents;
      grant select on public.documents to authenticated,service_role;
      grant update on public.documents to service_role;
      grant select on public.document_mvp_catalog,public.companies,public.document_content_jobs,public.financial_extracted_rows to service_role;
      insert into public.companies values ('${company}','${owner}','Outra unidade',true);
      insert into public.documents(id,owner_id,company_id,source_etag,file_name,provider,file_size,external_drive_id,external_file_id)
        values ('${document}','${owner}','${company}','v1','relatorio.xlsx','onedrive',42,'drive','item');
    `);
    await db.exec(await sql('mvp-day1-batch'));
    await db.exec(await sql('mvp-day2-text-template'));
    await db.exec(await sql('mvp-day2-text-route'));
    const migration = await sql('mvp-route-b-historical');
    await db.exec(`begin; ${migration}; rollback;`);
    assert.equal((await db.query("select to_regclass('public.document_mvp_historical_layouts') as table_name")).rows[0].table_name, null);
    await db.exec(migration);
    const call = (fn, args) => db.query(`select public.${fn}(${args.map((_, i) => `$${i+1}`).join(',')}) as result`, args)
      .then(result => result.rows[0].result);
    const begin = (id = owner, etag = 'v1') => call('document_mvp_begin_historical', [id, document, etag]);
    await db.exec('set role service_role');
    assert.equal((await begin()).status, 'empty');
    await db.exec('reset role');
    await db.query('insert into public.document_mvp_historical_layouts values ($1,\'v1\',$2,\'kawana-management-report\')', [document, sha]);
    await db.exec('set role service_role');
    assert.equal((await begin(owner, 'v2')).status, 'empty');
    assert.equal((await begin(outsider)).status, 'empty');
    const claim = await begin();
    assert.equal(claim.status, 'ready');
    assert.equal(claim.document.period, '2024-09-01');
    assert.equal((await begin()).status, 'busy');
    assert.deepEqual(await call('document_mvp_process_text', [owner, 1, [document]]), { status: 'busy' });
    const evidence = {
      documentId: document, sourceEtag: 'v1', sourceSha256: sha, period: '2024-09', status: 'needs_review',
      publishable: false, parserVersion: '12A.3',
      verified: [{ metric: 'expense', amountMinor: '210', currency: 'BRL', source: 'Despesas!F6', checks: ['Resumo!F6'] }],
      review: [{ metric: 'cash_available', reason: 'bank_reconciliation_required', sources: [] }],
    };
    const complete = result => call('document_mvp_complete_historical', [owner, claim.token, document, 'v1', '42', JSON.stringify(result)]);
    await assert.rejects(complete({ ...evidence, sourceSha256: 'b'.repeat(64) }), /invalid_historical_result/);
    assert.deepEqual(await complete(evidence), { status: 'completed', inserted: 1, candidates: 1 });
    assert.equal(await call('document_mvp_finish_batch', [owner, claim.token]), true);
    assert.deepEqual(await complete(evidence), { status: 'already_processed', inserted: 0 });
    assert.equal((await begin()).status, 'empty');
    await db.exec(`reset role; set role authenticated; set "request.jwt.claim.sub"='${owner}'`);
    assert.equal((await db.query('select * from public.document_mvp_text_results')).rows.length, 1);
    await assert.rejects(begin(), /permission denied/);
    await db.exec(`set "request.jwt.claim.sub"='${outsider}'`);
    assert.equal((await db.query('select * from public.document_mvp_text_results')).rows.length, 0);
    await db.exec(`reset role; update public.documents set source_etag='v2'; set role authenticated;
      set "request.jwt.claim.sub"='${owner}'`);
    assert.equal((await db.query('select * from public.document_mvp_text_results')).rows.length, 0);

    await db.exec('reset role');
    const freshDocument = '10000000-0000-4000-8000-000000000005';
    const sourceMetadata = (sourceEtag, extra = []) => JSON.stringify({ text_ingestion: {
      source_etag: sourceEtag, external_file_id: 'item', version: '13c-v1', status: 'extracted', sha256: sha, execution_id: '123',
      sheets: ['Resumo KWM', 'Receitas X Despesas KWN', 'Receitas KWN', 'Despesas KWN', 'Capa Relatório2', ...extra],
    } });
    await db.query('update public.documents set metadata=$1 where id=$2', [sourceMetadata('v1'), document]);
    await db.query(`insert into public.documents (id,owner_id,company_id,source_etag,metadata,file_name,provider,file_size,external_drive_id,external_file_id)
      values ($1,$2,$3,'first',$4,'relatorio.xlsx','onedrive',42,'drive','item')`, [freshDocument, owner, company, sourceMetadata('first', ['Aba bancária desconhecida'])]);
    const autoMigration = await sql('mvp-route-b-auto-admission');
    await db.exec(`begin; ${autoMigration}; rollback;`);
    await db.exec(autoMigration);
    const autoPlanMigration = await sql('mvp-route-b-auto-admission-plan');
    await db.exec(`begin; ${autoPlanMigration}; rollback;`);
    await db.exec(autoPlanMigration);
    const automatic = (id = owner) => call('document_mvp_begin_historical', [id]);
    await db.exec('set role service_role');
    assert.equal((await automatic()).status, 'empty');
    await db.exec('reset role');
    await db.query('update public.documents set metadata=$1 where id=$2', [sourceMetadata('first'), freshDocument]);
    await db.exec('set role service_role');
    assert.equal((await automatic()).status, 'empty');
    await db.exec('reset role');
    await db.query("insert into public.document_content_jobs values ($1,'first',1,$2,'extracted','xlsx','123')", [freshDocument, owner]);
    await db.exec('set role service_role');
    assert.equal((await automatic(outsider)).status, 'empty');
    assert.equal((await call('document_mvp_begin_historical', [owner, freshDocument, 'first'])).status, 'empty');
    const newClaim = await automatic();
    assert.equal(newClaim.status, 'ready');
    assert.equal(newClaim.document.id, freshDocument);
    assert.equal((await automatic()).status, 'busy');
    assert.equal(await call('document_mvp_finish_batch', [owner, newClaim.token]), true);
    assert.equal((await automatic()).status, 'empty');

    await db.exec('reset role');
    await db.query('update public.documents set metadata=$1 where id=$2', [sourceMetadata('v2'), document]);
    await db.query("insert into public.document_content_jobs values ($1,'v2',1,$2,'extracted','xlsx','123')", [document, owner]);
    await db.query('insert into public.financial_extracted_rows values ($1)', [document]);
    await db.exec('set role service_role');
    assert.equal((await automatic()).status, 'empty');

    await db.exec('reset role; delete from public.financial_extracted_rows; set role service_role');
    const newVersion = await automatic();
    assert.equal(newVersion.status, 'ready');
    assert.equal(newVersion.document.id, document);
    assert.equal(newVersion.document.source_etag, 'v2');
    assert.equal(await call('document_mvp_finish_batch', [owner, newVersion.token]), true);
    assert.equal((await automatic()).status, 'empty');
    await db.exec(`reset role;
      drop function public.document_mvp_begin_historical(uuid,uuid,text);
      alter function public.document_mvp_claim_admitted_historical(uuid,uuid,text) rename to document_mvp_begin_historical;
      revoke insert (document_id,source_etag,source_sha256,parser_profile) on public.document_mvp_historical_layouts from service_role;
      set role service_role;`);
    assert.equal((await automatic()).status, 'empty');
    assert.equal((await db.query('select count(*)::int as count from public.document_mvp_historical_layouts')).rows[0].count, 3);
  } finally { await db.close(); }
});
