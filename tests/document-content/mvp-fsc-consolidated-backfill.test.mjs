import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const { PGlite } = await import(process.env.PGLITE_MODULE || '@electric-sql/pglite');

test('o lote complementar preserva patrimônio líquido e recusa versões ou provas divergentes', async () => {
  const db = new PGlite();
  try {
    const owner = 'a0000000-0000-4000-8000-000000000001';
    const company = 'a0000000-0000-4000-8000-000000000002';
    await db.exec(`
      create table public.documents (
        id uuid primary key, owner_id uuid, company_id uuid, source_etag text,
        provider text, is_deleted boolean, processing_status text, file_name text,
        metadata jsonb, extracted_text text, classified_month int
      );
      create view public.document_mvp_catalog as select id, owner_id, 'FSC Consolidado'::text as unit,
        true as unit_bound, 'P1'::text as priority, 'reuse_text'::text as route,
        2025 as classified_year, classified_month from public.documents;
      create table public.document_mvp_batch_leases(owner_id uuid, expires_at timestamptz);
      create table public.document_mvp_text_results (
        document_id uuid, source_etag text, parser_version text, owner_id uuid, company_id uuid,
        period_year int, period_month int, evidence jsonb,
        primary key(document_id,source_etag,parser_version)
      );
      create role anon; create role authenticated; create role service_role;
    `);
    const evaluator = await readFile('scripts/supabase/staging/mvp-content-family-evaluator.sql','utf8');
    await db.exec(evaluator);
    const months = ['jan','fev','mar','abr','mai','jun','jul','ago','set','out'];
    const targets = [];
    for (const [index, month] of months.entries()) {
      const id = `b0000000-0000-4000-8000-${String(index+1).padStart(12,'0')}`;
      const text = ['Power BI Desktop','Visão Geral','Portfólio Consolidado Externo por Entidade (USD)',
        month+'/25','Portfólio Consolidado','Patrimônio Consolidado Brasil (BRL)','3,10 Mi',
        'Patrimônio Consolidado OffShore (USD)','4,25 Mi','Patrimônio Líquido Brasil (BRL)','1,20 Mi',
        'Patrimônio Líquido OffShore (USD)','2,10 Mi'].join('\n');
      await db.query(`insert into public.documents values
        ($1,$2,$3,'v1','onedrive',false,'completed','relatorio.pdf','{"text_ingestion":{"source_etag":"v1"}}',$4,$5)`,
      [id,owner,company,text,index+1]);
      await db.query(`insert into public.document_mvp_text_results values
        ($1,'v1','mvp-text-families-v1',$2,$3,2025,$4,
         jsonb_build_object('state','candidate','facts',(select jsonb_agg(f) from
           jsonb_array_elements(public.document_mvp_evaluate_families($5,2025,$4)) f where f->>'metric'='net_worth')))`,
      [id,owner,company,index+1,text]);
      const { rows } = await db.query(`select encode(sha256(convert_to(jsonb_agg(f order by f->>'currency')::text,'UTF8')),'hex') as digest
        from jsonb_array_elements(public.document_mvp_evaluate_families($1,2025,$2)) f where f->>'metric'='consolidated_wealth'`,[text,index+1]);
      targets.push({document_id:id,owner_id:owner,company_id:company,source_etag:'v1',
        period_year:2025,period_month:index+1,fact_sha256:rows[0].digest});
    }
    const template = await readFile('scripts/supabase/staging/mvp-fsc-consolidated-backfill.sql','utf8');
    const body = evaluator.split('-- BEGIN FAMILY SELECT')[1].split('-- END FAMILY SELECT')[0].trim();
    const batch = template.replace('$targets$[]$targets$', () => `$targets$${JSON.stringify(targets)}$targets$`)
      .replace(/\/\* BEGIN EVALUATOR \*\/[\s\S]+?\/\* END EVALUATOR \*\//, () => body);
    await db.exec("update public.documents set source_etag='v2' where classified_month=1");
    await assert.rejects(db.exec(batch), /fsc_backfill_source_or_evidence_changed/);
    await db.exec("rollback; update public.documents set source_etag='v1'");

    const run = () => db.exec(batch).then(results => results.flatMap(result => result.rows)
      .find(row => Object.hasOwn(row, 'inserted_documents')).inserted_documents);
    assert.equal(await run(), 10);
    assert.equal(await run(), 0);
    const { rows } = await db.query(`select f->>'metric' metric,count(*)::int n
      from public.document_mvp_text_results cross join lateral jsonb_array_elements(evidence->'facts') f
      group by 1 order by 1`);
    assert.deepEqual(rows,[{metric:'consolidated_wealth',n:20},{metric:'net_worth',n:20}]);
  } finally {
    await db.close();
  }
});
