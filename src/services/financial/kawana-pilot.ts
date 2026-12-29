import type { SupabaseClient } from "@supabase/supabase-js";
import type { FinanceReviewListResult, FinanceReviewRow } from "./review";

const cellParsers = ["kawana-xlsx-cells-reconciled-v1", "kawana-xlsx-cells-reconciled-v2"];
const historical = "kawana-12a3-historical-review-v1";
const pdf = "kawana-pdf-reconciled-v1";
const metrics = ["revenue", "expense", "net_result"] as const;

type Fact = { metric?: string; currency?: string; amount?: unknown; amountMinor?: unknown;
  year?: number; month?: number; period_kind?: string };
type Evidence = {
  unit?: string; state?: string; period_kind?: string; publishable?: boolean; facts?: Fact[];
  source_sha256?: string; expense_categories?: { category?: string; currency?: string; amount?: unknown }[];
  anchor?: { document_id?: string; source_etag?: string; parser?: string; source_sha256?: string;
    expense_minor?: number; result_minor?: number };
};
type Candidate = {
  document_id: string; source_etag: string; parser_version: string; period_year: number; period_month: number;
  evidence: Evidence | null;
  documents: { company_id: string; provider: string; is_deleted: boolean; file_name: string;
    source_etag: string; text_etag: string | null } | null;
};

function cents(value: unknown): number | null {
  if (typeof value === "string" && /^-?\d+(\.\d+)?$/.test(value)) value = Number(value);
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  const rounded = Math.round(value * 100);
  return Number.isSafeInteger(rounded) && Math.abs(value * 100 - rounded) < 0.00001 ? rounded : null;
}

function readMetric(row: Candidate, metric: typeof metrics[number]) {
  if (!Array.isArray(row.evidence?.facts)) return null;
  const facts = row.evidence.facts.filter(fact => fact?.metric === metric && fact.currency === "BRL");
  if (facts.length !== 1) return null;
  const fact = facts[0]!;
  if ((fact.year !== undefined && fact.year !== row.period_year) ||
      (fact.month !== undefined && fact.month !== row.period_month) ||
      (fact.period_kind !== undefined && fact.period_kind !== "monthly")) return null;
  if (row.parser_version !== historical) return cents(fact.amount);
  if (typeof fact.amountMinor !== "string" || !/^-?\d+$/.test(fact.amountMinor)) return null;
  const minor = Number(fact.amountMinor);
  return Number.isSafeInteger(minor) ? minor : null;
}

export function selectKawanaHistory(rows: Candidate[], companyId: string) {
  const periods = new Map<string, Candidate[]>();
  for (const row of rows) {
    const { documents: doc, evidence, period_year: year, period_month: month } = row;
    if (!Number.isInteger(year) || year < 1900 || year > 2099 ||
        !Number.isInteger(month) || month < 1 || month > 12 ||
        (year === 2026 && month === 9) ||
        !doc || doc.company_id !== companyId || doc.provider !== "onedrive" || doc.is_deleted !== false ||
        !row.source_etag || row.source_etag !== doc.source_etag ||
        (row.parser_version !== historical && row.source_etag !== doc.text_etag) ||
        evidence?.unit !== "Kawana" || evidence.state !== "candidate" ||
        evidence.publishable !== false || evidence.period_kind !== "monthly") continue;

    const monthText = String(month).padStart(2, "0");
    const extension = row.parser_version === pdf ? "pdf" : "xlsx";
    if (doc.file_name !== `${monthText}.${year} Relatório Gerencial Kawana.${extension}`) continue;

    const key = `${year}-${monthText}`;
    const group = periods.get(key) ?? [];
    group.push(row);
    periods.set(key, group);
  }

  return [...periods].sort(([left], [right]) => left.localeCompare(right)).flatMap(([period, group]) => {
    const options = group.flatMap(primary => {
      const parser = primary.parser_version;
      if (!cellParsers.includes(parser) && parser !== historical) return [];
      const expense = readMetric(primary, "expense");
      const result = readMetric(primary, "net_result");
      if (expense === null || expense < 0 || result === null) return [];

      let revenue = readMetric(primary, "revenue");
      let sources = 1;
      if (parser === historical) {
        const matches = group.filter(row => {
          const anchor = row.evidence?.anchor;
          return row.parser_version === pdf && anchor?.parser === historical &&
            anchor.document_id === primary.document_id && anchor.source_etag === primary.source_etag &&
            !!anchor.source_sha256 && anchor.source_sha256 === primary.evidence?.source_sha256 &&
            anchor.expense_minor === expense && anchor.result_minor === result;
        });
        if (matches.length !== 1) return [];
        revenue = readMetric(matches[0]!, "revenue");
        sources = 2;
      }
      if (revenue === null || revenue < 0 || revenue - expense !== result) return [];
      return [{ primary, revenue, expense, result, sources, rank: parser === historical ? 2 : cellParsers.indexOf(parser) }];
    }).sort((left, right) => left.rank - right.rank);
    const selected = options[0];
    if (!selected || options.some(option => option.rank === selected.rank &&
      (option.revenue !== selected.revenue || option.expense !== selected.expense || option.result !== selected.result))) return [];

    const items = selected.primary.evidence?.expense_categories;
    const categories = (Array.isArray(items) ? items : []).flatMap(category => {
      const value = cents(category?.amount);
      const name = typeof category?.category === "string" ? category.category.trim() : "";
      return category?.currency === "BRL" && name && value !== null && value >= 0 ? [{ name, value }] : [];
    });
    const validCategories = categories.length === items?.length &&
      new Set(categories.map(item => item.name)).size === categories.length &&
      categories.reduce((total, item) => total + item.value, 0) === selected.expense;

    return [{
      period, year: selected.primary.period_year, month: selected.primary.period_month, currency: "BRL",
      revenue: selected.revenue / 100, expense: selected.expense / 100, result: selected.result / 100,
      sources: selected.sources, status: "Em revisão",
      categories: validCategories ? categories.map(item => ({ name: item.name, value: item.value / 100 })) : [],
    }];
  });
}

type HistoryMonth = ReturnType<typeof selectKawanaHistory>[number];
type ReviewDocument = {
  id: string; source_etag: string; file_name: string;
  extracted_text: string | null; text_etag: string | null; text_version: string | null;
};

function readKawana2026Month(doc: ReviewDocument, period: string) {
  if (doc.text_etag !== doc.source_etag || doc.text_version !== "13c-v1" || !doc.extracted_text) return null;

  const combined = "RECEITAS X DESPESAS KWN";
  const revenueDetail = "RECEITAS KWN";
  const expenseDetail = "DESPESAS KWN";
  const sheets = new Map([combined, revenueDetail, expenseDetail]
    .map(sheet => [sheet, new Map<string, { type: string; value: unknown }>()]));
  for (const line of doc.extracted_text.split("\n")) {
    if (!line.trim()) continue;
    try {
      const entry = JSON.parse(line);
      const cells = sheets.get(entry?.at?.sheet?.trim());
      if (!cells) continue;
      const address = entry.at.cell;
      if (typeof address !== "string" || cells.has(address)) return null;
      cells.set(address, { type: entry.at.type, value: entry.value });
    } catch {
      return null;
    }
  }

  function monthlyColumn(sheet: string) {
    const columns = [...sheets.get(sheet)!].flatMap(([address, cell]) => {
      const date = `${period}-01`;
      if (!/^[A-Z]{1,3}4$/.test(address) || address === "A4" || address === "B4" ||
          cell.type !== "d" ||
          ![date, `${date} 00:00:00`, `${date}T00:00:00`].includes(String(cell.value))) return [];
      return [address.slice(0, -1)];
    });
    return columns.length === 1 ? columns[0] : null;
  }

  function amount(sheet: string, address: string) {
    const cell = sheets.get(sheet)?.get(address);
    return cell?.type === "n" ? cents(cell.value) : null;
  }

  const column = monthlyColumn(combined);
  const revenueColumn = monthlyColumn(revenueDetail);
  const expenseColumn = monthlyColumn(expenseDetail);
  const labels = sheets.get(combined)!;
  const revenueRows = [23, 24].filter(row => labels.get(`A${row}`)?.value === "Receita");
  if (!column || !revenueColumn || !expenseColumn || revenueRows.length !== 1 ||
      labels.get("A6")?.value !== "Resultado" || labels.get("A8")?.value !== "Despesa") return null;

  const revenue = amount(combined, `${column}${revenueRows[0]}`);
  const signedExpense = amount(combined, `${column}8`);
  const result = amount(combined, `${column}6`);
  if (revenue === null || revenue < 0 || signedExpense === null || signedExpense >= 0 ||
      result === null || revenue + signedExpense !== result ||
      amount(revenueDetail, `${revenueColumn}6`) !== revenue ||
      amount(expenseDetail, `${expenseColumn}6`) !== signedExpense) return null;
  return { revenue, expense: -signedExpense, result };
}

function isPendingKawana2026(row: FinanceReviewRow, companyId: string) {
  return row.company_id === companyId && row.review_status === "pending_review" &&
    row.source_version_current && row.is_deleted === false && row.currency === "BRL" &&
    row.source_usage_role !== "supporting" && row.source_etag &&
    /^2026-(0[1-8]|1[0-2])-01$/.test(row.period_month ?? "") &&
    metrics.some(metric => metric === row.metric);
}

export function selectKawana2026Review(rows: FinanceReviewRow[], documents: ReviewDocument[], companyId: string) {
  const groups = new Map<string, FinanceReviewRow[]>();
  const byId = new Map(documents.map(doc => [doc.id, doc]));
  for (const row of rows) {
    if (!isPendingKawana2026(row, companyId)) continue;
    const doc = byId.get(row.document_id);
    const period = row.period_month!.slice(0, 7);
    if (!doc || doc.source_etag !== row.source_etag ||
        doc.file_name !== `${period.slice(5)}.2026 Relatório Gerencial Kawana.xlsx`) continue;
    const candidates = groups.get(period) ?? [];
    candidates.push(row);
    groups.set(period, candidates);
  }
  return [...groups].flatMap(([period, candidates]): HistoryMonth[] => {
    const primary = candidates.filter(row => row.source_usage_role === "primary");
    const facts = primary.length ? primary : candidates;
    if (new Set(facts.map(row => JSON.stringify([row.document_id, row.source_etag]))).size !== 1) return [];
    if (facts.length !== metrics.length || new Set(facts.map(row => row.metric)).size !== metrics.length) return [];
    const monthly = readKawana2026Month(byId.get(facts[0]!.document_id)!, period);
    if (!monthly) return [];
    const { revenue, expense, result } = monthly;
    return [{ period, year: 2026, month: Number(period.slice(5)), currency: "BRL", status: "Em revisão",
      revenue: revenue / 100, expense: expense / 100, result: result / 100, sources: 1, categories: [] }];
  });
}

export async function getKawanaPilotData(
  client: Pick<SupabaseClient, "from">,
  loadPending?: (limit: number, offset: number) => Promise<FinanceReviewListResult>,
) {
  const { data: companies, error: companyError } = await client.from("companies").select("id")
    .eq("name", "Kawana").eq("is_active", true).limit(2);
  if (companyError || !companies || companies.length > 1) throw new Error("Unidade Kawana indisponível.");
  const companyId = companies[0]?.id;
  if (typeof companyId !== "string") return [];

  const rows: Candidate[] = [];
  const pageSize = 100;
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await client.from("document_mvp_text_results")
      .select("document_id,source_etag,parser_version,period_year,period_month,evidence,documents!inner(company_id,provider,is_deleted,file_name,source_etag,text_etag:metadata->text_ingestion->>source_etag)")
      .eq("company_id", companyId)
      .eq("evidence->>state", "candidate")
      .in("parser_version", [...cellParsers, historical, pdf])
      .order("document_id").order("parser_version").order("source_etag")
      .range(offset, offset + pageSize - 1);
    if (error || !data) throw new Error("Leitura do histórico Kawana indisponível.");
    rows.push(...data as unknown as Candidate[]);
    if (data.length < pageSize) break;
  }
  const months = selectKawanaHistory(rows, companyId);
  if (!loadPending) return months;

  const pending: FinanceReviewRow[] = [];
  for (let offset = 0; ; offset += pageSize) {
    const page = await loadPending(pageSize, offset);
    pending.push(...page.items.filter(row => isPendingKawana2026(row, companyId)));
    if (!page.items.length || offset + page.items.length >= page.total) break;
  }
  const ids = [...new Set(pending.map(row => row.document_id))];
  if (!ids.length) return months;
  const { data: documents, error: documentError } = await client.from("documents")
    .select("id,source_etag,file_name,extracted_text,text_etag:metadata->text_ingestion->>source_etag,text_version:metadata->text_ingestion->>version")
    .eq("company_id", companyId).eq("provider", "onedrive").eq("is_deleted", false).in("id", ids);
  if (documentError || !documents) throw new Error("Origem dos relatórios Kawana de 2026 indisponível.");

  const seen = new Set(months.map(month => month.period));
  const current2026 = selectKawana2026Review(pending, documents, companyId).filter(month => !seen.has(month.period));
  return [...months, ...current2026].sort((left, right) => left.period.localeCompare(right.period));
}
