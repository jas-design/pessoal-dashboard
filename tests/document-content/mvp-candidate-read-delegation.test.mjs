import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';

const { PGlite } = await import(process.env.PGLITE_MODULE || '@electric-sql/pglite');
const id = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

test('delegação lê candidatos atuais de uma unidade sem herdar revisão nem publicação', async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role;
      create schema auth; create schema financial_private;
      grant usage on schema auth to authenticated;
      create table auth.users(id uuid primary key);
      create function auth.uid() returns uuid language sql stable as
        $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
      create table public.companies(id uuid primary key, owner_id uuid, is_active boolean);
      create table public.company_members(company_id uuid, user_id uuid, role text, created_at timestamptz);
      create table public.documents(id uuid primary key, owner_id uuid, company_id uuid,
        is_deleted boolean, source_etag text, metadata jsonb, file_name text);
      create table public.document_mvp_text_results(document_id uuid, owner_id uuid, company_id uuid,
        source_etag text, parser_version text, period_year int, period_month int, evidence jsonb);
      alter table public.document_mvp_text_results enable row level security;
      create policy owner_read on public.document_mvp_text_results for select to authenticated using(owner_id=auth.uid());
      grant select on public.document_mvp_text_results to authenticated;
      insert into auth.users values ('${id(1)}'),('${id(2)}'),('${id(3)}');
      insert into public.companies values ('${id(4)}','${id(1)}',true),('${id(5)}','${id(1)}',true);
      insert into public.company_members values
        ('${id(4)}','${id(2)}','viewer','2026-12-05'),('${id(5)}','${id(2)}','viewer','2026-12-05');
      insert into public.documents values
        ('${id(6)}','${id(1)}','${id(4)}',false,'v1','{"text_ingestion":{"source_etag":"v1"}}','atual.pdf'),
        ('${id(7)}','${id(1)}','${id(4)}',false,'v2','{}','desatualizado.pdf'),
        ('${id(8)}','${id(1)}','${id(4)}',false,'v3','{}','histórico.xlsx'),
        ('${id(9)}','${id(1)}','${id(5)}',false,'v1','{}','outra-unidade.xlsx');
      insert into public.document_mvp_text_results values
        ('${id(6)}','${id(1)}','${id(4)}','v1','mvp-text-v1',2026,null,'{"state":"candidate","facts":[],"private_note":"remover"}'),
        ('${id(7)}','${id(1)}','${id(4)}','v1','mvp-text-v1',2026,1,'{"state":"candidate","facts":[]}'),
        ('${id(8)}','${id(1)}','${id(4)}','v3','kawana-12a3-historical-review-v1',2025,6,'{"state":"candidate","facts":[]}'),
        ('${id(9)}','${id(1)}','${id(5)}','v1','kawana-12a3-historical-review-v1',2025,6,'{"state":"candidate","facts":[]}');
    `);
    await db.exec(await readFile('scripts/supabase/staging/mvp-candidate-read-delegation.sql', 'utf8'));
    const as = n => db.exec(`reset role; set role authenticated; set "request.jwt.claim.sub"='${id(n)}'`);
    const grant = (allow, delegate = 2) => db.query(
      'select public.document_mvp_manage_candidate_reader($1,$2,$3)', [id(4),id(delegate),allow]
    );
    const read = (company = 4, historical = false, year = null, month = null) => db.query(
      'select * from public.document_mvp_list_delegated_candidates($1,$2,$3,$4)', [id(company),historical,year,month]
    ).then(result => result.rows);
    await as(2);
    await assert.rejects(read(), /não concedida/);
    await assert.rejects(grant(true,3), /proprietário/);
    await as(1);
    await assert.rejects(grant(true,3), /vínculo ativo/);
    await grant(true);
    await grant(true);
    await as(2);
    const rows = await read(4,false,2026);
    assert.equal(rows.length,1);
    assert.equal(rows[0].documents.file_name,'atual.pdf');
    assert.equal(rows[0].evidence.private_note,undefined);
    assert.equal((await read(4,true,2025,6)).length,1);
    assert.equal((await read(4,false,2026,1)).length,0);
    await assert.rejects(read(5,true), /não concedida/);
    assert.equal((await db.query('select * from public.document_mvp_text_results')).rows.length,0);
    await assert.rejects(db.exec('update public.document_mvp_text_results set evidence=null'), /permission denied/);
    await as(3);
    await assert.rejects(read(), /não concedida/);
    await as(1);
    await grant(false);
    await as(2);
    await assert.rejects(read(), /não concedida/);
    await as(1);
    await grant(true);
    await db.exec(`reset role; delete from public.company_members where company_id='${id(4)}';
      insert into public.company_members values ('${id(4)}','${id(2)}','viewer','2026-12-06')`);
    await as(2);
    await assert.rejects(read(), /não concedida/);
    await db.exec('reset role; set role anon');
    await assert.rejects(read(), /permission denied/);
  } finally { await db.close(); }
});
