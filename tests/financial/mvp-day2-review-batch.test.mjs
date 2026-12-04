import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';

const { PGlite } = await import(process.env.PGLITE_MODULE || '@electric-sql/pglite');
const owner = '10000000-0000-4000-8000-000000000001';
const company = '10000000-0000-4000-8000-000000000002';
const document = '10000000-0000-4000-8000-000000000003';

test('aprovação mensal usa a RPC de revisão, reverte o lote e é idempotente', async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon; create role authenticated;
      create schema auth; create schema financial_private;
      create function auth.uid() returns uuid language sql stable as
        $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
      create table companies(id uuid primary key,owner_id uuid,name text,is_active boolean);
      create function company_can_decide_financial_review(p_id uuid) returns boolean language sql as
        $$select exists(select 1 from public.companies where id=p_id and owner_id=auth.uid())$$;
      create table documents(id uuid primary key,owner_id uuid,company_id uuid,is_deleted boolean,source_etag text,file_name text);
      create table financial_extracted_rows(
        id uuid primary key,owner_id uuid,company_id uuid,document_id uuid,source_etag text,
        source_company_name text,period_month date,metric text,amount numeric,currency text,
        sheet_name text,source_row integer,contract_version integer,logical_key text,
        review_status text,review_revision integer,reviewed_at timestamptz,reviewed_by uuid,review_note text
      );
      create table financial_review_document_policy(document_id uuid,owner_id uuid,usage_role text);
      create table financial_review_audit(
        owner_id uuid,document_id uuid,extraction_row_id uuid,actor_id uuid,event_type text,
        old_value text,new_value text,reason text,source_etag text,snapshot jsonb
      );
      create table financial_monthly_metrics_published(company_id uuid,period_month date);
      insert into companies values ('${company}','${owner}','Kawana',true);
      insert into documents values ('${document}','${owner}','${company}',false,'e1','original.xlsx');
      insert into financial_review_document_policy values ('${document}','${owner}','primary');
      insert into financial_monthly_metrics_published values ('${company}','2026-09-01');
      insert into financial_extracted_rows
        (id,owner_id,company_id,document_id,source_etag,period_month,metric,amount,currency,
         contract_version,logical_key,review_status,review_revision)
      select gen_random_uuid(),'${owner}','${company}','${document}','e1','2026-01-01',
         metric,amount,'BRL',2,metric,'pending_review',0
      from (values ('revenue',100),('expense',30),('net_result',69),('cash_available',25)) v(metric,amount);
    `);
    const baseline = await readFile(new URL('../../scripts/supabase/baselines/07c2-current-financial-review-functions.sql', import.meta.url), 'utf8');
    await db.exec(baseline.slice(baseline.indexOf('CREATE OR REPLACE FUNCTION financial_private.finance_review_decide_impl('),
      baseline.indexOf('CREATE OR REPLACE FUNCTION financial_private.finance_review_history_impl(')));
    await db.exec(`create function public.finance_review_decide(uuid,text,text,integer) returns jsonb language sql as
      $$select financial_private.finance_review_decide_impl($1,$2,$3,$4)$$;`);
    await db.exec(await readFile(new URL('../../scripts/supabase/staging/mvp-day2-finance-review-batch.sql', import.meta.url), 'utf8'));
    const { rows: [{ items }] } = await db.query(`select jsonb_agg(jsonb_build_object('id',id,'expected_revision',0)) as items
      from financial_extracted_rows`);
    await db.exec('set role authenticated');
    const review = (month) => db.query('select finance_review_kawana_month_batch($1,$2,$3,$4) as result',
      [company, month, JSON.stringify(items), 'Conferência do original']);
    await assert.rejects(review('2026-01-01'), /review_scope_invalid/);
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [owner]);
    await assert.rejects(review('2026-09-01'), /review_scope_invalid/);
    await assert.rejects(review('2026-01-01'), /monthly_values_do_not_reconcile/);
    await db.exec('reset role');
    assert.equal((await db.query('select count(*)::integer as n from financial_review_audit')).rows[0].n, 0);
    assert.equal((await db.query('select sum(review_revision)::integer as n from financial_extracted_rows')).rows[0].n, 0);
    await db.exec("update financial_extracted_rows set amount=70 where metric='net_result'; set role authenticated;");
    assert.equal((await review('2026-01-01')).rows[0].result.changed, 4);
    assert.equal((await review('2026-01-01')).rows[0].result.changed, 0);
    await db.exec('reset role');
    assert.equal((await db.query('select count(*)::integer as n from financial_review_audit')).rows[0].n, 4);
    assert.equal((await db.query('select count(*)::integer as n from financial_monthly_metrics_published')).rows[0].n, 1);
  } finally {
    await db.close();
  }
});
