import assert from "node:assert/strict";
import test from "node:test";
import {
  buildExpenseCategoryChart,
  buildReviewCharts,
  normalizeCandidateReports,
  selectMorganStanleyPositions,
  historicalParser,
  type CandidateRow,
} from "../../src/services/documents/review-indicators";
import { combinePeriods, financialOverviewTab, financialOverviewUrl, matchesPeriod, periodKey, readLabiaDreContext, readPeriodSelection, writePeriodSelection } from "../../src/services/financial/period-selection";

function row(overrides: Partial<CandidateRow> = {}): CandidateRow {
  return {
    document_id: "test-document",
    period_year: 2025,
    period_month: 5,
    documents: { file_name: "test.pdf" },
    source_etag: "test-etag",
    evidence: null,
    ...overrides,
  };
}

test("combina períodos com a origem sem exigir publicação ou mês", () => {
  const options = combinePeriods({
    official: ["2026-09"],
    review: ["2025", "2025-05-14"],
    catalog: ["2024", "2026-09", "2024"],
    document: ["2026-07"],
  });
  assert.deepEqual(options, [
    { key: "2026-09", sources: ["official", "catalog"] },
    { key: "2026-07", sources: ["document"] },
    { key: "2025-05-14", sources: ["review"] },
    { key: "2025", sources: ["review"] },
    { key: "2024", sources: ["catalog"] },
  ]);
  assert(!matchesPeriod("2025", "2025-05"));
  assert(matchesPeriod("2025", "2025"));
  assert(matchesPeriod("2025-05-14", "2025-05"));
  assert(!matchesPeriod("2025-05-14", "2025-05-15"));
  assert.equal(periodKey(2025, 2, 29), "");
});

test("troca de unidade libera o recorte antigo sem perder a unidade ou a aba", () => {
  const params = new URLSearchParams("company=test&view=overview");
  writePeriodSelection(params, "2025-05-14");
  assert.equal(params.get("month"), "5");
  assert.equal(readPeriodSelection(params), "2025-05-14");
  writePeriodSelection(params, "2025");
  assert.equal(params.get("month"), null);
  assert.equal(readPeriodSelection(params), "2025");
  writePeriodSelection(params, "all");
  assert.equal(params.toString(), "company=test&view=overview");
  assert.equal(readPeriodSelection(params), "all");
});

test("Dashboard e Financeiro compartilham empresa, aba e período sem depender do link do piloto", () => {
  const original = new URL("http://localhost:4321/dashboard?pilot=kawana&period=2026-08&year=2026&month=8");
  assert.equal(financialOverviewTab(original.searchParams), "review");
  const review = financialOverviewUrl(original, "/financeiro", "kawana-id", "review");
  assert.equal(review.pathname, "/financeiro");
  assert.equal(review.searchParams.get("company"), "kawana-id");
  assert.equal(review.searchParams.has("pilot"), false);
  assert.equal(readPeriodSelection(review.searchParams), "2026-08");
  assert.equal(financialOverviewTab(review.searchParams), "review");
  const official = financialOverviewUrl(review, "/dashboard", "kawana-id", "official");
  assert.equal(readPeriodSelection(official.searchParams), "2026-08");
  assert.equal(financialOverviewTab(official.searchParams), "official");
  assert.equal(financialOverviewTab(new URLSearchParams("company=kawana-id")), "review");
  official.searchParams.set("view", "pagar");
  assert.equal(financialOverviewTab(official.searchParams), "operational");
});

test("normaliza os cinco formatos e conserva moeda, escala, natureza e proveniência", () => {
  const rows = [
    row({ parser_version: historicalParser, evidence: { facts: [{ metric: "expense", currency: "BRL", amountMinor: "-12345", source: "D12" }] } }),
    row({ evidence: { period_kind: "position", facts: [{ metric: "investment_equity_gross_subtotal", currency: "BRL", amount: 100, as_of: "2025-05-14", line: 21, date_line: 18, header_line: 20 }] } }),
    row({ evidence: { facts: [{ metric: "investment_account_value", currency: "USD", amount: 200, as_of: "2025-05-31", line: 8, period_kind: "position", year: 2025, month: 5 }] } }),
    row({ evidence: { facts: [{ metric: "net_worth", currency: "USD", amount: 300000, line: 9, period_kind: "position", year: 2025, month: 5, display_unit: 10000 }] } }),
    row({ period_month: null, evidence: { facts: [{ metric: "tax_withheld", currency: "BRL", amount: 0, line: 10, period_kind: "annual", year: 2025 }] } }),
  ];
  const facts = normalizeCandidateReports(rows, "Teste").flatMap(report => report.facts);
  assert.equal(facts.length, 5);
  assert.deepEqual(facts.map(fact => fact.periodKey), ["2025-05", "2025-05-14", "2025-05-31", "2025-05", "2025"]);
  assert.deepEqual(facts.map(fact => fact.currency), ["BRL", "BRL", "USD", "USD", "BRL"]);
  assert.equal(facts[0]?.amount, -123.45);
  assert.equal(facts[0]?.amountDivisor, 100);
  assert.equal(facts[0]?.reference, "D12");
  assert.equal(facts[3]?.displayUnit, 10000);
  assert.equal(facts[3]?.asOf, null);
  assert.equal(facts[4]?.exercise, 2025);
  assert.equal(facts[4]?.month, null);
  assert.equal(facts[4]?.amount, 0);
  assert(facts.every(fact => fact.sourceEtag === "test-etag" && fact.state === "candidate"));
});

test("descarta valor ausente e recebe novas propostas sem preencher dados não retornados", () => {
  const missing = row({ evidence: { facts: [{ metric: "equity", currency: "BRL", line: 1, period_kind: "position" }] } });
  assert.deepEqual(normalizeCandidateReports([missing], "Teste")[0]?.facts, []);
  const approvedShape = row({ source_etag: undefined, evidence: { facts: [{ metric: "equity", amount: 12, currency: "BRL", line: 1, period_kind: "position" }] } });
  const facts = normalizeCandidateReports([missing, approvedShape], "Teste", false).flatMap(report => report.facts);
  assert.equal(facts.length, 1);
  assert.equal(facts[0]?.sourceEtag, null);
  assert.equal(facts[0]?.reference, "Linha 1");
  const positional = row({ period_year: 2024, period_month: null, evidence: { facts: [
    { metric: "tax_refund", amount: 12, currency: "BRL", line: 1013, page: 25, period_kind: "annual" },
  ] } });
  const [report] = normalizeCandidateReports([positional], "Tributário");
  assert.equal(report?.facts[0]?.reference, "Página 25");
  assert.equal(report?.facts[0]?.periodKey, "2024");
});

test("destaca apenas os períodos internos comprovados das DREs", () => {
  assert.equal(readLabiaDreContext("Demonstração do resultado\n01/01/2026 - 31/07/2026\nExercício em 31/07/2026")?.key, "2026-07");
  assert.equal(readLabiaDreContext("Demonstração do resultado do exercício em 31/12/2025")?.key, "2025");
  assert.equal(readLabiaDreContext("Demonstração do resultado sem período interno")?.key, "");
  assert.equal(readLabiaDreContext("Data cadastrada: 31/12/2025"), null);
});

test("gráficos separam rubricas e moedas e preservam lacunas e conflitos", () => {
  const rows = normalizeCandidateReports([
    row({ evidence: { period_kind: "position", facts: [
      { metric: "net_worth", currency: "BRL", amount: 7, line: 1 },
      { metric: "consolidated_wealth", currency: "BRL", amount: 9, line: 2 },
      { metric: "net_worth", currency: "USD", amount: 2, line: 3 },
    ] } }),
    row({ period_month: 6, evidence: { period_kind: "position", facts: [
      { metric: "net_worth", currency: "BRL", amount: 4, line: 1 },
      { metric: "net_worth", currency: "BRL", amount: 5, line: 2 },
      { metric: "consolidated_wealth", currency: "BRL", amount: 0, line: 3 },
    ] } }),
  ], "FSC Consolidado").flatMap(entry => entry.facts);
  const [brl, usd] = buildReviewCharts(rows, ["net_worth", "consolidated_wealth"]);
  assert.equal(brl?.currency, "BRL");
  assert.deepEqual(brl?.series.map(series => series.values), [[7, null], [9, 0]]);
  assert.equal(usd?.currency, "USD");
  assert.deepEqual(usd?.periods, ["2025-05"]);
  assert.deepEqual(usd?.series[0]?.values, [2]);
  assert.deepEqual(buildReviewCharts([], []), []);
});

test("gráficos exibem os indicadores XLSX reconciliados da Kawana", () => {
  const periods = [
    [1, 4789.56, 81609.92, -76820.36],
    [2, 4775.58, 43641.88, -38866.30],
    [3, 83606.88, 63327.18, 20279.70],
    [4, 576.78, 91360.52, -90783.74],
    [5, 4701.82, 106387.18, -101685.36],
    [6, 4030.50, 91053.42, -87022.92],
  ];
  const rows = normalizeCandidateReports(periods.map(([month, revenue, expense, netResult]) => row({
    period_month: month,
    parser_version: "kawana-xlsx-cells-reconciled-v1",
    evidence: { state: "candidate", period_kind: "monthly", facts: [
      { metric: "revenue", currency: "BRL", amount: revenue, line: 20 },
      { metric: "expense", currency: "BRL", amount: expense, line: 8 },
      { metric: "net_result", currency: "BRL", amount: netResult, line: 6 },
    ] },
  })), "Kawana").flatMap(report => report.facts);

  const [chart] = buildReviewCharts(rows, ["expense", "total_expense", "net_result"]);
  assert.deepEqual(chart?.periods, ["2025-01", "2025-02", "2025-03", "2025-04", "2025-05", "2025-06"]);
  assert.deepEqual(chart?.series.map(series => series.metric), ["expense", "net_result", "revenue"]);
  assert.deepEqual(chart?.series[2]?.values, periods.map(period => period[1]));
});

test("categorias Kawana alimentam gráfico separado sem repetir o total mensal", () => {
  const reports = normalizeCandidateReports([1, 2].map(month => row({
    period_month: month,
    evidence: {
      state: "candidate",
      period_kind: "monthly",
      facts: [{ metric: "expense", currency: "BRL", amount: month * 100, line: 8 }],
      expense_categories: Array.from({ length: 9 }, (_, index) => ({
        category: `Categoria ${index + 1}`,
        amount: index === 8 ? month * 20 : month * 10,
        currency: "BRL",
        cell: `${String.fromCharCode(66 + month)}${index + 9}`,
      })),
    },
  })), "Kawana");
  const categories = reports.flatMap(report => report.expenseCategories);
  const chart = buildExpenseCategoryChart(categories);
  assert.equal(categories.length, 18);
  assert.deepEqual(chart?.periods, ["2025-01", "2025-02"]);
  assert.equal(chart?.series.length, 6);
  assert.equal(chart?.series.some(series => series.category === "Despesas"), false);
  assert.equal(chart?.series.flatMap(series => series.values)
    .reduce<number>((sum, value) => sum + (value ?? 0), 0), 300);
});

test("posições Offshore mantêm total e componentes como séries independentes", () => {
  const metrics = ["offshore_statement_total_value", "offshore_cash_availability",
    "offshore_fixed_income_and_preferreds", "offshore_mutual_funds"];
  const rows = normalizeCandidateReports([
    row({ evidence: { state: "candidate", period_kind: "position", facts: metrics.map((metric, index) => ({
      metric, currency: "USD", amount: [100, 10, 20, 40][index], as_of: "2025-05-31", line: index + 1,
    })) } }),
  ], "FSC Offshore").flatMap(report => report.facts);
  const [chart] = buildReviewCharts(rows, metrics);
  assert.equal(chart?.currency, "USD");
  assert.deepEqual(chart?.periods, ["2025-05-31"]);
  assert.deepEqual(chart?.series.map(series => [series.metric, series.values]), metrics.map(
    (metric, index) => [metric, [[100, 10, 20, 40][index]]],
  ));
});

test("piloto Morgan Stanley mantém três posições de fechamento comparáveis em USD", () => {
  const report = (name: string, month: number, asOf: string, currency = "USD", sourceEtag = "current") => row({
    document_id: name, source_etag: sourceEtag, documents: { file_name: name },
    evidence: { state: "candidate", facts: [{
      metric: "offshore_statement_total_value", amount: month * 100,
      currency, period_kind: "position", as_of: asOf, line: 12,
    }] },
  });
  const rows = normalizeCandidateReports([
    report("04.2026 Extrato Morgan Stanley.pdf", 4, "2026-04-30"),
    report("09.2026 Extrato Morgan Stanley.pdf", 9, "2026-09-30"),
    report("10.2026 Extrato Morgan Stanley.pdf", 10, "2026-10-31"),
    report("07.2026 Extrato iCapital Apollo Lakshmi.pdf", 7, "2026-07-31"),
    report("05.2026 Extrato Morgan Stanley.pdf", 5, "2026-05-20"),
    report("06.2026 Extrato Morgan Stanley.pdf", 6, "2026-06-30", "BRL"),
    report("08.2026 Extrato Morgan Stanley.pdf", 8, "2026-08-31", "USD", ""),
  ], "FSC Offshore").flatMap(report => report.facts);
  const [chart] = buildReviewCharts(selectMorganStanleyPositions(rows), ["offshore_statement_total_value"]);
  assert.deepEqual(chart?.periods, ["2026-04-30", "2026-09-30", "2026-10-31"]);
  assert.deepEqual(chart?.series[0]?.values, [400, 900, 1000]);
  assert.equal(chart?.currency, "USD");
});
