import assert from "node:assert/strict";
import test from "node:test";
import { createClient } from "@supabase/supabase-js";
import { getKawanaPilotData, selectKawana2026Review, selectKawanaHistory } from "../../src/services/financial/kawana-pilot";
import type { FinanceReviewRow } from "../../src/services/financial/review";

type Candidate = Parameters<typeof selectKawanaHistory>[0][number];
const company = "kawana-test";
const historical = "kawana-12a3-historical-review-v1";
const pdf = "kawana-pdf-reconciled-v1";

function report(year: number, month: number, parser = "kawana-xlsx-cells-reconciled-v1"): Candidate {
  const id = `${year}-${month}-${parser}`;
  return {
    document_id: id, source_etag: "current", parser_version: parser,
    period_year: year, period_month: month,
    documents: { company_id: company, provider: "onedrive", is_deleted: false, source_etag: "current",
      text_etag: "current", file_name: `${String(month).padStart(2, "0")}.${year} Relatório Gerencial Kawana.${parser === pdf ? "pdf" : "xlsx"}` },
    evidence: { unit: "Kawana", state: "candidate", publishable: false, period_kind: "monthly",
      source_sha256: "test-hash",
      facts: [
        { metric: "revenue", currency: "BRL", amount: 100.1 },
        { metric: "expense", currency: "BRL", amount: 200.2 },
        { metric: "net_result", currency: "BRL", amount: -100.1 },
      ],
      expense_categories: [{ category: "Despesas operacionais", currency: "BRL", amount: 200.2 }],
    },
  };
}

function pair(year: number, month: number) {
  const xlsx = report(year, month, historical);
  xlsx.evidence!.facts = [
    { metric: "expense", currency: "BRL", amountMinor: "20020" },
    { metric: "net_result", currency: "BRL", amountMinor: "-10010" },
  ];
  xlsx.evidence!.expense_categories = [];
  const pdfReport = report(year, month, pdf);
  pdfReport.evidence!.facts = [{ metric: "revenue", currency: "BRL", amount: 100.1, year, month }];
  pdfReport.evidence!.anchor = { parser: historical, document_id: xlsx.document_id,
    source_etag: xlsx.source_etag, source_sha256: xlsx.evidence!.source_sha256,
    expense_minor: 20020, result_minor: -10010 };
  return [xlsx, pdfReport] as const;
}

test("o mesmo serviço descobre anos e meses conciliados e consulta apenas Kawana", async () => {
  const urls: URL[] = [];
  const supabase = createClient("https://pilot.example", "test-key", {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: async input => {
      const url = new URL(String(input));
      urls.push(url);
      return Response.json(url.pathname.endsWith("/companies")
        ? [{ id: company }]
        : [...pair(2025, 12), report(2023, 1), report(2024, 3), report(2026, 9), report(2025, 6)]);
    } },
  });
  const data = await getKawanaPilotData(supabase);
  assert.equal(urls[0]?.searchParams.get("name"), "eq.Kawana");
  assert.equal(urls[1]?.searchParams.get("company_id"), `eq.${company}`);
  assert.deepEqual(data.map(row => [row.period, row.currency, row.status, row.sources, row.categories.length]), [
    ["2023-01", "BRL", "Em revisão", 1, 1], ["2024-03", "BRL", "Em revisão", 1, 1],
    ["2025-06", "BRL", "Em revisão", 1, 1], ["2025-12", "BRL", "Em revisão", 2, 0],
  ]);
});

test("prioriza a planilha completa sobre o par PDF/XLSX e conserva uma linha por competência", () => {
  const primary = report(2025, 6);
  const result = selectKawanaHistory([primary, primary, ...pair(2025, 6)], company);
  assert.equal(result.length, 1);
  assert.deepEqual([result[0]?.revenue, result[0]?.expense, result[0]?.result, result[0]?.sources],
    [100.1, 200.2, -100.1, 1]);

  const different = report(2025, 6);
  different.evidence!.facts![0]!.amount = 101.1;
  different.evidence!.facts![2]!.amount = -99.1;
  assert.deepEqual(selectKawanaHistory([primary, different], company), []);
});

test("omite lacunas, ETags vencidos, documentos desvinculados e combinações sem âncora", () => {
  const [xlsx, pdfReport] = pair(2024, 3);
  const stale = report(2025, 2);
  stale.documents!.source_etag = "new";
  const usd = report(2025, 3);
  usd.evidence!.facts![0]!.currency = "USD";
  const wrongPeriod = report(2025, 4);
  wrongPeriod.evidence!.facts![0]!.month = 5;
  const foreign = report(2025, 5);
  foreign.documents!.company_id = "other";
  pdfReport.evidence!.anchor!.source_etag = "old";
  assert.deepEqual(selectKawanaHistory([stale, usd, wrongPeriod, foreign, xlsx, pdfReport], company), []);
});

test("mantém os totais provados e omite categorias incompletas ou duplicadas", () => {
  const first = report(2025, 1);
  first.evidence!.expense_categories![0]!.amount = 1;
  const duplicate = report(2025, 2);
  duplicate.evidence!.expense_categories = [
    { category: "Duplicada", currency: "BRL", amount: 100.1 },
    { category: "Duplicada", currency: "BRL", amount: 100.1 },
  ];
  const zero = report(2025, 3);
  zero.evidence!.facts![0]!.amount = 0;
  zero.evidence!.facts![2]!.amount = -200.2;
  const rows = selectKawanaHistory([first, duplicate, zero], company);
  assert.deepEqual(rows.map(row => row.categories.length), [0, 0, 1]);
  assert.equal(rows[2]?.revenue, 0);
});

test("reconcilia células mensais vigentes em 2026 sem somar os acumulados da fila", () => {
  const documents = [1, 2, 3, 4, 5, 6, 7, 9].map(month => {
    const combined = "RECEITAS X DESPESAS KWN";
    const date = `2026-0${month}-01 00:00:00`;
    const cells = [
      [combined, "A6", "s", "Resultado"], [combined, "A8", "s", "Despesa"],
      [combined, "A24", "s", "Receita"], [combined, "C4", "d", date],
      [combined, "C24", "n", 4.1], [combined, "C8", "n", -20.2], [combined, "C6", "n", -16.1],
      [combined, "B24", "n", 100.1], [combined, "B8", "n", -200.2], [combined, "B6", "n", -100.1],
      ["RECEITAS KWN", "C4", "d", date], ["RECEITAS KWN", "C6", "n", 4.1],
      ["DESPESAS KWN", "D4", "d", date], ["DESPESAS KWN", "D6", "n", month === 5 ? -21.2 : -20.2],
    ];
    if (month === 6) cells.push([combined, "D4", "d", date]);
    return {
      id: String(month),
      source_etag: month === 3 ? "new" : "current",
      text_etag: month === 4 ? "old" : "current",
      text_version: "13c-v1",
      file_name: `0${month}.2026 Relatório Gerencial Kawana.xlsx`,
      extracted_text: cells.map(([sheet, cell, type, value]) => JSON.stringify({ at: { sheet, cell, type }, value })).join("\n"),
    };
  });
  const rows = documents.flatMap(doc => [["revenue", 100.1], ["expense", 200.2], ["net_result", -100.1]]
    .map(([metric, amount]) => ({
      document_id: doc.id, company_id: company, source_etag: "current", period_month: `2026-0${doc.id}-01`,
      metric, amount, currency: "BRL", source_version_current: true, is_deleted: false,
      source_usage_role: "unclassified", review_status: doc.id === "2" ? "approved" : "pending_review",
    } as FinanceReviewRow)));
  const months = selectKawana2026Review(rows, documents, company);
  assert.deepEqual(months.map(month => [month.period, month.revenue, month.expense, month.result, month.status]), [
    ["2026-01", 4.1, 20.2, -16.1, "Em revisão"],
    ["2026-07", 4.1, 20.2, -16.1, "Em revisão"],
  ]);
});
