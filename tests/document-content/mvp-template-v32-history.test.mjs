import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const { PGlite } = await import(process.env.PGLITE_MODULE || "@electric-sql/pglite");
const migrationPath = "supabase/migrations/20261222132600_mvp_template_v32_history.sql";
const owner = "10000000-0000-4000-8000-000000000001";
const companies = {
  fscPf: "10000000-0000-4000-8000-000000000010",
  consolidated: "10000000-0000-4000-8000-000000000011",
  kawana: "10000000-0000-4000-8000-000000000012",
};
const documents = {
  julius: "10000000-0000-4000-8000-000000000020",
  consolidated: "10000000-0000-4000-8000-000000000021",
  kawana: "10000000-0000-4000-8000-000000000022",
};
const sha = "a".repeat(64);

function ocrText(lines) {
  return lines.flatMap((line, block) => line.split(" ").map((value, word) => JSON.stringify({
    at: { page: 1, block: String(block + 1), line: "1", word: String(word + 1), confidence: 99 },
    value,
  }))).join("\n");
}

function kawanaCells() {
  const cells = [];
  const add = (sheet, cell, type, value) => cells.push(JSON.stringify({ at: { sheet, cell, type }, value }));
  const date = "2023-01-01 00:00:00";
  add("RECEITAS X DESPESAS KWN", "A6", "s", "Resultado");
  add("RECEITAS X DESPESAS KWN", "A8", "s", "Despesa");
  add("RECEITAS X DESPESAS KWN", "A20", "s", "RECEITAS");
  add("RECEITAS X DESPESAS KWN", "C4", "d", date);
  add("RECEITAS X DESPESAS KWN", "C6", "n", 50);
  add("RECEITAS X DESPESAS KWN", "C8", "n", -100);
  add("RECEITAS X DESPESAS KWN", "C20", "n", 150);
  add("RECEITAS KWN", "C4", "d", date);
  add("RECEITAS KWN", "C6", "n", 150);
  add("DESPESAS KWN", "C4", "d", date);
  add("DESPESAS KWN", "C6", "n", -100);
  for (let row = 9; row <= 17; row += 1) {
    add("RECEITAS X DESPESAS KWN", `A${row}`, "s", `Categoria ${row - 8}`);
    add("RECEITAS X DESPESAS KWN", `C${row}`, "n", row === 9 ? -20 : -10);
  }
  return cells.join("\n");
}

test("V3.2 recupera famílias comprovadas, limita o lote e repete com zero", async () => {
  const sql = await readFile(migrationPath, "utf8");
  assert.doesNotMatch(sql, /\b(?:grant|revoke)\b/i);
  assert.doesNotMatch(sql, /\b(?:policy|row level security)\b/i);
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create role service_role bypassrls;
      create table public.companies(id uuid primary key, owner_id uuid, name text, is_active boolean default true);
      create table public.documents(
        id uuid primary key, owner_id uuid, company_id uuid, source_etag text, file_name text,
        extracted_text text, metadata jsonb, provider text default 'onedrive',
        processing_status text default 'completed', is_deleted boolean default false
      );
      create table public.document_mvp_catalog(
        id uuid, owner_id uuid, company_id uuid, source_etag text, unit text,
        unit_bound boolean, priority text, route text, classified_year integer, classified_month integer
      );
      create table public.document_mvp_text_results(
        document_id uuid, source_etag text, parser_version text, owner_id uuid, company_id uuid,
        period_year integer, period_month integer, evidence jsonb,
        primary key(document_id, source_etag, parser_version)
      );
      create table public.document_mvp_batch_leases(owner_id uuid, expires_at timestamptz);
      grant select on public.companies, public.documents, public.document_mvp_catalog,
        public.document_mvp_batch_leases to service_role;
      grant select, insert on public.document_mvp_text_results to service_role;
    `);
    for (const [key, id] of Object.entries(companies)) {
      const name = key === "fscPf" ? "FSC PF" : key === "consolidated" ? "FSC Consolidado" : "Kawana";
      await db.query("insert into public.companies values ($1,$2,$3,true)", [id, owner, name]);
    }
    const juliusText = [
      "RELATÓRIO GERENCIAL",
      "Portfólio (R$) Mês atual Mês anterior Ano 12m",
      "Saldo final bruto 2.500 4.000",
      "Demais ativos 700.000 Total geral 702.500",
    ].join("\n");
    const consolidatedText = ocrText([
      "Visão Geral",
      "Patrimônio Consolidado Brasil (BRL)", "100,50 Mi",
      "Patrimônio Consolidado OffShore (USD)", "8,25 Mi",
      "Patrimônio Líquido Brasil (BRL)", "30,50 Mi",
      "Patrimônio Líquido OffShore (USD)", "7,75 Mi",
    ]);
    const fixtures = [
      [documents.julius, companies.fscPf, "08.2026 Relatório Gerencial Julius Baer 301674-2.pdf", juliusText,
        { text_ingestion: { source_etag: "v1", version: "13b-pdf-text-v1" } }, "FSC PF", 2026, 8],
      [documents.consolidated, companies.consolidated, "03.2025 Relatório Consolidado FSC.pdf", consolidatedText,
        { text_ingestion: { source_etag: "v1", version: "13c-v1", kind: "ocr", sha256: sha } }, "FSC Consolidado", 2025, 3],
      [documents.kawana, companies.kawana, "01.2023 Relatório Gerencial Kawana.xlsx", kawanaCells(),
        { text_ingestion: { source_etag: "v1", version: "13c-v1", kind: "xlsx", sha256: sha } }, "Kawana", 2023, 1],
    ];
    for (const [id, company, fileName, text, metadata, unit, year, month] of fixtures) {
      await db.query(`insert into public.documents(id,owner_id,company_id,source_etag,file_name,extracted_text,metadata)
        values($1,$2,$3,'v1',$4,$5,$6)`, [id, owner, company, fileName, text, metadata]);
      await db.query(`insert into public.document_mvp_catalog
        values($1,$2,$3,'v1',$4,true,'P1','reuse_text',$5,$6)`, [id, owner, company, unit, year, month]);
    }
    await db.exec(sql);
    await db.exec("set role service_role");
    const run = limit => db.query(
      "select public.document_mvp_process_history_v32($1,$2) result", [owner, limit]
    ).then(response => response.rows[0].result);
    assert.deepEqual(await run(2), {
      status: "ok", processed: 2, candidates: 2, metrics: 5, categories: 0,
      families: { julius_baer_total_assets: 1, consolidated_wealth_ocr: 1, kawana_xlsx_reconciled: 0 },
    });
    assert.deepEqual(await run(2), {
      status: "ok", processed: 1, candidates: 1, metrics: 3, categories: 9,
      families: { julius_baer_total_assets: 0, consolidated_wealth_ocr: 0, kawana_xlsx_reconciled: 1 },
    });
    assert.deepEqual(await run(10), {
      status: "ok", processed: 0, candidates: 0, metrics: 0, categories: 0,
      families: { julius_baer_total_assets: 0, consolidated_wealth_ocr: 0, kawana_xlsx_reconciled: 0 },
    });
    const rows = (await db.query("select evidence from public.document_mvp_text_results order by period_year desc")).rows;
    assert.equal(rows.length, 3);
    assert.equal(rows.flatMap(row => row.evidence.facts).length, 8);
    assert.equal(rows.find(row => row.evidence.family === "julius_baer_total_assets")
      .evidence.facts[0].amount, 702500);
    assert.equal(rows.find(row => row.evidence.family === "consolidated_wealth_ocr")
      .evidence.facts[0].amount, 100500000);
    assert.equal(rows.find(row => row.evidence.family === "kawana_xlsx_reconciled")
      .evidence.expense_categories.length, 9);
    await db.exec("reset role; set role anon");
    await assert.rejects(db.query(
      "select public.document_mvp_process_history_v32($1,1)", [owner]
    ), /history_v32_service_role_only/);
  } finally {
    await db.close();
  }
});
