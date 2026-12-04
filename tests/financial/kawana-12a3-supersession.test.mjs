import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';

const { PGlite } = await import(process.env.PGLITE_MODULE || '@electric-sql/pglite');
const matrixPath = process.env.KAWANA_MATRIX || 'n8n/backups/2026-11-26-pilot/financial-diff-24083.local.json';
const matrix = JSON.parse(await readFile(matrixPath, 'utf8'));
const uuid = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');

test('32 fatos reconciliados em transações por mês, com falha intermediária revertida', async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role authenticated; create role anon; create role service_role;
      create schema auth; create schema financial_private;
      create table auth.users (id uuid primary key);
      create function auth.uid() returns uuid language sql stable as
        $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
      create table public.companies (id uuid primary key, owner_id uuid, name text, is_active boolean);
      create table public.company_members (company_id uuid,user_id uuid,role text,created_at timestamptz default now(),
        primary key(company_id,user_id));
      create function public.company_can_decide_financial_review(p_company_id uuid)
        returns boolean language sql stable as $$
        select exists(select 1 from public.companies c where c.id=p_company_id and c.owner_id=auth.uid())
        or exists(select 1 from public.company_members m where m.company_id=p_company_id and m.user_id=auth.uid() and m.role='admin') $$;
      create table public.documents (id uuid primary key, owner_id uuid, company_id uuid, source_etag text,
        period_year integer, period_month integer, file_name text, is_deleted boolean default false);
      create table public.financial_extracted_rows (
        id uuid primary key default gen_random_uuid(), owner_id uuid, document_id uuid,
        source_etag text, company_id uuid, source_company_name text, period_month date,
        metric text, amount numeric, currency text, sheet_name text, source_row integer,
        source_cell text, logical_key text, contract_version integer, review_status text,
        review_revision integer default 0, reviewed_at timestamptz, reviewed_by uuid, review_note text,
        unique(document_id, source_etag, sheet_name, source_row, metric),
        unique(document_id, source_etag, logical_key)
      );
      create table public.financial_review_audit (
        owner_id uuid, document_id uuid, extraction_row_id uuid, actor_id uuid,
        event_type text, old_value text, new_value text, reason text, source_etag text, snapshot jsonb
      );
      create table public.financial_monthly_metrics_published (company_id uuid, period_month date, marker text);
      create table public.financial_review_document_policy (document_id uuid, owner_id uuid, usage_role text);
      create function public.finance_complete_document(uuid,uuid,text,text,jsonb,text,text)
        returns void language sql as $$
        insert into public.financial_extracted_rows (document_id,source_etag,sheet_name,source_row,metric)
        values ($1,$3,'legacy',1,'revenue')
        ON CONFLICT (document_id, source_etag, sheet_name, source_row, metric) DO NOTHING $$;
      insert into public.companies values ('${uuid(1)}','${uuid(2)}','Kawana',true);
      insert into public.companies values ('${uuid(7)}','${uuid(2)}','Outra unidade',true);
      insert into auth.users values ('${uuid(2)}'),('${uuid(3)}');
      insert into public.company_members(company_id,user_id,role) values ('${uuid(1)}','${uuid(3)}','admin');
      insert into public.financial_monthly_metrics_published values ('${uuid(1)}','2026-09-01','original');`);
    const baseline = await readFile('supabase/migrations/20261016121000_secure_financial_review_access.sql', 'utf8');
    const start = baseline.indexOf('create or replace function financial_private.finance_review_decide_impl');
    const actualReject = baseline.slice(start, baseline.indexOf('create or replace function', start + 1));
    await db.exec(actualReject + `
      create function public.finance_review_decide(uuid,text,text,integer) returns jsonb
        language sql as $$ select financial_private.finance_review_decide_impl($1,$2,$3,$4) $$;`);
    const installation = await readFile('scripts/supabase/staging/kawana-12a3-supersession.sql', 'utf8');
    const rollback = await readFile('scripts/supabase/staging/kawana-12a3-supersession-rollback.sql', 'utf8');
    await db.exec(installation);
    await db.exec(rollback);
    await db.exec(installation);
    await db.exec(`begin;
      select public.finance_complete_document('${uuid(999)}',null,'legacy',null,null,null,null);
      select public.finance_complete_document('${uuid(999)}',null,'legacy',null,null,null,null);
      rollback;`);
    assert.equal(matrix.rows.length, 32);
    const manifests = [];
    for (let month = 1; month <= 8; month++) {
      const mm = String(month).padStart(2, '0');
      const monthDate = `2026-${mm}-01`;
      const documentId = uuid(100 + month);
      const etag = `synthetic-test-${month}`;
      const matches = matrix.rows.filter(row => row.competencia === monthDate.slice(0, 7));
      const oldFacts = matches.sort((a,b) => a.metrica.localeCompare(b.metrica));
      await db.query('insert into public.documents values ($1,$2,$3,$4,2026,$5,$6,false)',
        [documentId, uuid(2), uuid(1), etag, month, `${mm}.2026 Relatório Gerencial Kawana.xlsx`]);
      const manifest = [];
      for (const [index, row] of oldFacts.entries()) {
        const oldId = uuid(month * 10 + index + 200);
        const [sheet, cell] = row.referencia_pendente.split('!');
        const newCell = row.referencia_12a3.split('!')[1];
        await db.query(`insert into public.financial_extracted_rows
          (id, owner_id, document_id, source_etag, company_id, source_company_name, period_month, metric, amount,
           currency,sheet_name,source_row,source_cell,contract_version,review_status,review_revision)
          values ($1,$2,$3,$4,$5,'Kawana',$6,$7,$8,'BRL',$9,$10,$11,2,'pending_review',$12)`,
        [oldId,uuid(2),documentId,etag,uuid(1),monthDate,row.metrica,row.valor_pendente_brl,
          sheet, Number(cell.slice(1)),cell,row.revisao_esperada]);
        manifest.push({ old_id: oldId, expected_revision: row.revisao_esperada, metric: row.metrica,
          old_amount: row.valor_pendente_brl, new_amount: row.valor_12a3_brl, old_cell: cell, new_cell: newCell });
      }
      const params = [uuid(1), documentId, etag, monthDate, JSON.stringify(manifest), 'Reconciliacao validada'];
      await db.query(`insert into financial_private.kawana_12a3_approved_manifests
        select $1,$2,$3,$4,sha256(convert_to((select jsonb_agg(value order by value->>'metric')
        from jsonb_array_elements($5::jsonb))::text,'UTF8'))`, params.slice(0,5));
      manifests.push(params);
    }
    const run = params => db.query('select public.finance_supersede_kawana_12a3($1,$2,$3,$4,$5,$6) as result', params)
      .then(r => r.rows[0].result);
    const counts = async () => (await db.query(`select count(*)::int as facts,
      count(*) filter (where review_status = 'rejected')::int as rejected,
      (select count(*)::int from public.financial_review_audit) as audits
      from public.financial_extracted_rows`)).rows[0];

    await db.exec(`set role authenticated; set "request.jwt.claim.sub" = '${uuid(3)}'`);
    await assert.rejects(run(manifests[0]), /Escopo 12A.3 invalido/);
    await db.exec(`reset role; set "request.jwt.claim.sub" = '${uuid(2)}'`);
    const tampered = [...manifests[0]];
    const changes = JSON.parse(tampered[4]);
    changes[0].new_amount = '0';
    tampered[4] = JSON.stringify(changes);
    await assert.rejects(run(tampered), /Manifesto ainda nao autorizado/);
    const september = [...manifests[0]]; september[3] = '2026-09-01';
    await assert.rejects(run(september), /Manifesto 12A.3 invalido/);

    await db.exec(`create function public.fail_revenue() returns trigger language plpgsql as
      $$ begin if new.metric = 'revenue' then raise exception 'simulated late failure'; end if; return new; end $$;
      create trigger late_failure before insert on public.financial_extracted_rows
      for each row execute function public.fail_revenue();`);
    await assert.rejects(run(manifests[0]), /simulated late failure/);
    assert.deepEqual(await counts(), { facts: 32, rejected: 0, audits: 0 });
    await db.exec('drop trigger late_failure on public.financial_extracted_rows');
    const delegation = await readFile('scripts/supabase/staging/kawana-12a3-delegation.sql', 'utf8');
    await db.exec(delegation);
    const identity = async person => db.exec(`reset role; set role authenticated; set "request.jwt.claim.sub" = '${uuid(person)}'`);
    const grant = async (allow, company = 1) => (await db.query(
      'select public.finance_manage_kawana_12a3_delegate($1,$2,$3) as granted',
      [uuid(company),uuid(3),allow])).rows[0].granted;
    await identity(3);
    await assert.rejects(run(manifests[0]), /Delegacao 12A.3 ausente/);
    await assert.rejects(grant(true), /Delegacao 12A.3 invalida|Somente o proprietario/);
    await assert.rejects(db.query('select * from financial_private.kawana_12a3_delegations'), /permission denied/);
    await identity(2);
    await assert.rejects(grant(true,7), /Somente o proprietario/);
    assert.equal(await grant(true), true);
    assert.equal(await grant(true), true);
    await identity(3);
    assert.equal((await db.query('select public.finance_can_reconcile_kawana_12a3($1) as can_run', [uuid(1)])).rows[0].can_run, true);
    const january = await run(manifests[0]);
    assert.equal(january.inserted, 3);
    assert.equal(Object.keys(january.fact_ids).length, 4);
    assert.deepEqual(await run(manifests[0]), { inserted: 0, fact_ids: january.fact_ids });
    const crossCompany = [...manifests[1]]; crossCompany[0] = uuid(7);
    await assert.rejects(run(crossCompany), /Escopo 12A.3 invalido/);
    await db.exec("reset role; update public.company_members set role='viewer'");
    await identity(3);
    await assert.rejects(run(manifests[1]), /Delegacao 12A.3 ausente/);
    await db.exec("reset role; update public.company_members set role='admin'");
    await identity(2);
    assert.deepEqual(await run(manifests[0]), { inserted: 0, fact_ids: january.fact_ids });
    assert.equal(await grant(false), false);
    await identity(3);
    await assert.rejects(run(manifests[1]), /Delegacao 12A.3 ausente/);
    await db.exec('reset role');
    const ownership = await db.query(`select count(*)::int as count from public.financial_extracted_rows
      where supersedes_fact_id is not null and owner_id='${uuid(2)}'`);
    assert.equal(ownership.rows[0].count, 3);
    assert.deepEqual((await db.query('select distinct owner_id,actor_id,event_type from public.financial_review_audit')).rows,
      [{ owner_id: uuid(2), actor_id: uuid(3), event_type: 'reject' }]);
    assert.deepEqual((await db.query('select granted_by, revoked_by from financial_private.kawana_12a3_delegations')).rows,
      [{ granted_by: uuid(2), revoked_by: uuid(2) }]);
    for (const params of manifests.slice(1)) {
      await identity(2);
      const first = await run(params);
      assert.equal(first.inserted, 3);
      assert.equal(Object.keys(first.fact_ids).length, 4);
      assert.deepEqual(await run(params), { inserted: 0, fact_ids: first.fact_ids });
      await db.exec('reset role');
    }
    assert.deepEqual(await counts(), { facts: 56, rejected: 24, audits: 24 });
    assert.deepEqual((await db.query('select marker from public.financial_monthly_metrics_published')).rows,
      [{ marker: 'original' }]);
    await assert.rejects(db.exec(rollback), /Supersessao registrada/);
    await db.exec('rollback');
    assert.deepEqual(await counts(), { facts: 56, rejected: 24, audits: 24 });
  } finally {
    await db.close();
  }
});
