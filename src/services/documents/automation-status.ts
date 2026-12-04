import supabase from "../../lib/supabase/browser";

const historicalParser = "kawana-12a3-historical-review-v1";

export async function getAutomationStatus(companyId?: string) {
  const scopedDocuments = () => {
    const query = supabase.from("documents").select("id", { count: "exact", head: true })
      .eq("is_deleted", false);
    return companyId ? query.eq("company_id", companyId) : query;
  };
  const latest = supabase.from("documents").select("updated_at").eq("is_deleted", false)
    .not("metadata->automation_mvp", "is", null).order("updated_at", { ascending: false }).limit(1);
  const results = await Promise.all([
    scopedDocuments(),
    scopedDocuments().not("metadata->automation_mvp", "is", null),
    scopedDocuments().not("extracted_text", "is", null).neq("extracted_text", ""),
    companyId ? latest.eq("company_id", companyId) : latest,
  ]);
  if (results.some(result => result.error)) throw new Error("Cobertura indisponível.");
  return {
    total: results[0].count ?? 0,
    classified: results[1].count ?? 0,
    withText: results[2].count ?? 0,
    latest: results[3].data?.[0]?.updated_at as string | undefined,
  };
}

export async function getDocumentCoverageByCategory(companyId: string) {
  const groups = new Map<string, { year: string; category: string; count: number }>();
  const pageSize = 500;
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await supabase.from("documents")
      .select("period_year, classified_year:metadata->automation_mvp->>year, category:metadata->automation_mvp->>category")
      .eq("company_id", companyId).eq("is_deleted", false)
      .order("id").range(from, from + pageSize - 1);
    if (error) throw error;
    for (const row of data) {
      const year = String(row.period_year ?? row.classified_year ?? "");
      const verifiedYear = /^\d{4}$/.test(year) ? year : "Sem ano";
      const category = row.category || "Sem categoria";
      const key = JSON.stringify([verifiedYear, category]);
      const group = groups.get(key) ?? { year: verifiedYear, category, count: 0 };
      group.count++;
      groups.set(key, group);
    }
    if (data.length < pageSize) return [...groups.values()]
      .sort((a, b) => (Number(b.year) || 0) - (Number(a.year) || 0) || a.category.localeCompare(b.category, "pt-BR"));
  }
}

export async function getAutomationCandidates(companyId: string, year: string, month: string) {
  let read = supabase.from("document_mvp_text_results")
    .select("document_id, period_year, period_month, evidence, documents(file_name)")
    .eq("company_id", companyId)
    .eq("evidence->>state", "candidate")
    .neq("parser_version", historicalParser)
    .order("period_year", { ascending: false })
    .order("period_month", { ascending: false, nullsFirst: false })
    .order("document_id")
    .limit(100);
  if (year && /^\d{4}$/.test(year)) read = read.eq("period_year", Number(year));
  if (month && /^(?:0?[1-9]|1[0-2])$/.test(month)) read = read.eq("period_month", Number(month));
  const { data, error } = await read;
  if (error?.code === "PGRST205" || error?.code === "42P01") return null;
  if (error) throw new Error("Não foi possível carregar os candidatos em revisão.");
  return (data ?? []).flatMap(row => {
    const related = Array.isArray(row.documents) ? row.documents[0] : row.documents;
    const fileName = related?.file_name;
    if (typeof fileName !== "string" || !Array.isArray(row.evidence?.facts)) return [];
    return row.evidence.facts.flatMap((fact: Record<string, unknown>) => (
      typeof fact.metric === "string" && typeof fact.amount === "number" &&
      Number.isFinite(fact.amount) && (fact.currency === "BRL" || fact.currency === "USD") && Number.isInteger(fact.line)
        ? [{ documentId: row.document_id, fileName, metric: fact.metric, amount: fact.amount, line: Number(fact.line), currency: fact.currency,
          approximate: typeof fact.display_unit === "number" && fact.display_unit > 1,
          periodKind: typeof fact.period_kind === "string" ? fact.period_kind :
            typeof row.evidence.period_kind === "string" ? row.evidence.period_kind : "",
          period: typeof fact.as_of === "string" ? fact.as_of :
            Number.isInteger(row.period_month) ? `${String(row.period_month).padStart(2, "0")}/${row.period_year}` : String(row.period_year ?? "") }]
        : []
    ));
  });
}

export async function getHistoricalReview(companyId: string, year: string, month: string) {
  let query = supabase.from("document_mvp_text_results")
    .select("period_year, period_month, evidence, documents(file_name)")
    .eq("company_id", companyId)
    .eq("parser_version", historicalParser)
    .eq("evidence->>state", "candidate")
    .order("period_year", { ascending: false })
    .order("period_month", { ascending: false })
    .limit(100);
  if (/^\d{4}$/.test(year)) query = query.eq("period_year", Number(year));
  if (/^(?:0?[1-9]|1[0-2])$/.test(month)) query = query.eq("period_month", Number(month));
  const { data, error } = await query;
  if (error) throw new Error("Não foi possível carregar os relatórios históricos.");
  return (data ?? []).flatMap(row => {
    const document = Array.isArray(row.documents) ? row.documents[0] : row.documents;
    if (typeof document?.file_name !== "string" || !Number.isInteger(row.period_year) ||
        !Number.isInteger(row.period_month) || !row.evidence || typeof row.evidence.unit !== "string") return [];
    const rawFacts: unknown[] = Array.isArray(row.evidence.facts) ? row.evidence.facts : [];
    const rawReview: unknown[] = Array.isArray(row.evidence.review) ? row.evidence.review : [];
    return [{
      fileName: document.file_name,
      unit: row.evidence.unit as string,
      period: `${String(row.period_month).padStart(2, "0")}/${row.period_year}`,
      facts: rawFacts.flatMap(f => {
        const fact = f as { metric?: string; amountMinor?: string; currency?: string; source?: string } | null;
        if (typeof fact?.metric !== "string" || typeof fact?.source !== "string" ||
            fact.currency !== "BRL" || typeof fact.amountMinor !== "string" ||
            !/^-?\d+$/.test(fact.amountMinor)) return [];
        const minor = Number(fact.amountMinor);
        return Number.isSafeInteger(minor) ? [{ metric: fact.metric, amount: minor / 100, source: fact.source }] : [];
      }),
      review: rawReview.flatMap(r => {
        const item = r as { metric?: string; reason?: string } | null;
        return typeof item?.metric === "string" && typeof item.reason === "string"
          ? [{ metric: item.metric, reason: item.reason }]
          : [];
      }),
    }];
  });
}
