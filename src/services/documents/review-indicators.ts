import { displayPeriod, periodKey } from "../financial/period-selection";

export const historicalParser = "kawana-12a3-historical-review-v1";

interface CandidateDocument {
  file_name?: string;
  company_id?: string;
  provider?: string;
  is_deleted?: boolean;
  source_etag?: string;
  text_etag?: string;
}

export interface CandidateRow {
  document_id: string;
  period_year: number | null;
  period_month: number | null;
  evidence: {
    state?: string;
    period_kind?: string;
    facts?: unknown[];
    review?: unknown[];
    expense_categories?: unknown[];
  } | null;
  documents: CandidateDocument | CandidateDocument[] | null;
  source_etag?: string;
  parser_version?: string;
}

export interface ReviewIndicator {
  unit: string;
  metric: string;
  amount: number;
  currency: "BRL" | "USD";
  displayUnit: number;
  amountDivisor: number;
  year: number;
  month: number | null;
  exercise: number | null;
  asOf: string | null;
  periodKind: "monthly" | "annual" | "position" | "cumulative";
  periodKey: string;
  period: string;
  documentId: string;
  fileName: string;
  reference: string;
  sourceEtag: string | null;
  state: "candidate";
}

export interface ReviewExpenseCategory {
  category: string;
  amount: number;
  currency: "BRL" | "USD";
  periodKey: string;
  period: string;
  documentId: string;
  fileName: string;
  reference: string;
  sourceEtag: string | null;
}

const morganStanleyMetrics = new Set([
  "offshore_statement_total_value", "offshore_cash_availability",
  "offshore_fixed_income_and_preferreds", "offshore_mutual_funds",
]);

export function selectMorganStanleyPositions(rows: ReviewIndicator[]) {
  return rows.filter(row => {
    if (row.unit !== "FSC Offshore" || row.currency !== "USD" || row.periodKind !== "position" ||
        !row.sourceEtag || !row.asOf || !row.month || !morganStanleyMetrics.has(row.metric)) return false;
    const month = String(row.month).padStart(2, "0");
    const lastDay = new Date(Date.UTC(row.year, row.month, 0)).getUTCDate();
    return row.fileName === `${month}.${row.year} Extrato Morgan Stanley.pdf` &&
      row.asOf === `${row.year}-${month}-${lastDay}`;
  });
}

export function buildReviewCharts(rows: ReviewIndicator[], priority: string[]) {
  const groups = new Map<string, ReviewIndicator[]>();
  for (const row of rows) {
    const key = `${row.periodKind}/${row.currency}`;
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }
  return [...groups.values()].map(group => {
    const { currency, periodKind } = group[0]!;
    const periods = [...new Set(group.map(row => row.periodKey))].sort();
    const available = new Set(group.map(row => row.metric));
    const series = [...new Set([...priority, ...available])].filter(metric => available.has(metric)).map(metric => {
      const values = periods.map(period => {
        const amounts = new Set(group.filter(row => row.metric === metric && row.periodKey === period).map(row => row.amount));
        return amounts.size === 1 ? [...amounts][0]! : null;
      });
      return { metric, values };
    }).filter(series => series.values.some(value => value !== null));
    return { currency, periodKind, periods, series };
  }).filter(chart => chart.series.length > 0);
}

export function buildExpenseCategoryChart(rows: ReviewExpenseCategory[], maxCategories = 5) {
  const periods = [...new Set(rows.map(row => row.periodKey))].sort();
  if (!periods.length || maxCategories < 1) return null;
  const amounts = new Map<string, Set<number>>();
  for (const row of rows) {
    const key = JSON.stringify([row.periodKey, row.category]);
    const values = amounts.get(key) ?? new Set<number>();
    values.add(row.amount);
    amounts.set(key, values);
  }
  const categories = [...new Set(rows.map(row => row.category))];
  const resolved = (period: string, category: string) => {
    const values = amounts.get(JSON.stringify([period, category]));
    return values?.size === 1 ? [...values][0]! : null;
  };
  const ranked = categories.map(category => ({
    category,
    total: periods.reduce((sum, period) => sum + (resolved(period, category) ?? 0), 0),
  })).sort((a, b) => b.total - a.total || a.category.localeCompare(b.category, "pt-BR"));
  const primary = ranked.slice(0, maxCategories).map(item => item.category);
  const remaining = ranked.slice(maxCategories).map(item => item.category);
  const series = primary.map(category => ({
    category,
    values: periods.map(period => resolved(period, category)),
  }));
  if (remaining.length) {
    series.push({
      category: "Outras categorias",
      values: periods.map(period => {
        const values = remaining.map(category => resolved(period, category)).filter(value => value !== null);
        return values.length ? values.reduce((sum, value) => sum + value, 0) : null;
      }),
    });
  }
  return { currency: rows[0]!.currency, periods, series };
}

export function normalizeCandidateReports(rows: CandidateRow[], unit: string, delegatedHistorical?: boolean) {
  return rows.flatMap(row => {
    const document = Array.isArray(row.documents) ? row.documents[0] : row.documents;
    if (!document?.file_name || !row.document_id || !row.evidence) return [];
    const fileName = document.file_name;
    const historical = delegatedHistorical ?? row.parser_version === historicalParser;
    const facts = (Array.isArray(row.evidence.facts) ? row.evidence.facts : []).flatMap(raw => {
      if (!raw || typeof raw !== "object") return [];
      const fact = raw as Record<string, unknown>;
      if (typeof fact.metric !== "string" || (fact.currency !== "BRL" && fact.currency !== "USD")) return [];
      if (historical && fact.currency !== "BRL") return [];
      const kind = historical ? "monthly" : fact.period_kind ?? row.evidence?.period_kind;
      if (kind !== "monthly" && kind !== "annual" && kind !== "position" && kind !== "cumulative") return [];
      const [y, m, d] = typeof fact.as_of === "string" ? fact.as_of.split("-") : [];
      const asOf = d && periodKey(y, m, d) === fact.as_of ? fact.as_of : null;
      const year = Number(kind === "position" && asOf ? y : fact.year ?? row.period_year);
      const month = kind === "annual" ? null : Number(kind === "position" && asOf ? m : fact.month ?? row.period_month) || null;
      const key = kind === "position" && asOf ? asOf : periodKey(year, month);
      if (!key || ((kind === "position" || kind === "monthly") && month === null)) return [];
      const minor = historical && typeof fact.amountMinor === "string" && /^-?\d+$/.test(fact.amountMinor)
        ? Number(fact.amountMinor) : NaN;
      const amount = historical ? (Number.isSafeInteger(minor) ? minor / 100 : NaN) : fact.amount;
      const reference = historical ? (typeof fact.source === "string" ? fact.source : "")
        : typeof fact.page === "number" && Number.isInteger(fact.page) && fact.page > 0 ? `Página ${fact.page}`
          : typeof fact.line === "number" && Number.isInteger(fact.line) && fact.line > 0 ? `Linha ${fact.line}` : "";
      if (typeof amount !== "number" || !Number.isFinite(amount) || !reference) return [];
      const indicator: ReviewIndicator = {
        unit, metric: fact.metric, amount, currency: fact.currency, year, month,
        exercise: kind === "annual" ? year : null, asOf, periodKind: kind, periodKey: key,
        displayUnit: typeof fact.display_unit === "number" && fact.display_unit > 1 ? fact.display_unit : 1,
        amountDivisor: historical ? 100 : 1, period: displayPeriod(key),
        documentId: row.document_id, fileName, reference, sourceEtag: row.source_etag ?? null, state: "candidate",
      };
      return [indicator];
    });
    const review = (Array.isArray(row.evidence.review) ? row.evidence.review : []).flatMap(raw => {
      if (!raw || typeof raw !== "object") return [];
      const item = raw as { metric?: unknown; reason?: unknown };
      return typeof item.metric === "string" && typeof item.reason === "string"
        ? [{ metric: item.metric, reason: item.reason }] : [];
    });
    const categoryPeriod = periodKey(row.period_year, row.period_month);
    const expenseCategories: ReviewExpenseCategory[] = categoryPeriod
      ? (Array.isArray(row.evidence.expense_categories) ? row.evidence.expense_categories : []).flatMap(raw => {
          if (!raw || typeof raw !== "object") return [];
          const item = raw as Record<string, unknown>;
          const category = typeof item.category === "string" ? item.category.trim() : "";
          const amount = item.amount;
          const currency = item.currency;
          const reference = typeof item.cell === "string" ? item.cell : "";
          if (!category || typeof amount !== "number" || !Number.isFinite(amount) || amount < 0 ||
              (currency !== "BRL" && currency !== "USD") || !reference) return [];
          return [{ category, amount, currency, periodKey: categoryPeriod, period: displayPeriod(categoryPeriod),
            documentId: row.document_id, fileName, reference, sourceEtag: row.source_etag ?? null }];
        }) : [];
    return [{ documentId: row.document_id, fileName, unit, historical, facts, review, expenseCategories,
      periodKey: periodKey(row.period_year, row.period_month), sourceEtag: row.source_etag ?? null }];
  });
}
