import supabase from "../../lib/supabase/browser";
import { historicalParser, normalizeCandidateReports, type CandidateRow } from "./review-indicators";

export async function listCandidateReaderMembers(companyId: string) {
  const { data, error } = await supabase.from("company_members").select("user_id,role")
    .eq("company_id", companyId).in("role", ["admin", "reviewer", "viewer"]).order("user_id");
  if (error) throw error;
  return data;
}

export async function setCandidateReader(companyId: string, delegateId: string, grant: boolean) {
  const { data, error } = await supabase.rpc("document_mvp_manage_candidate_reader", {
    p_company_id: companyId, p_delegate_id: delegateId, p_grant: grant,
  });
  if (error || data !== grant) throw new Error("Não foi possível confirmar a alteração de leitura.");
}

export async function getAutomationReviewUnit(companyId: string, userId: string) {
  const { data, error } = await supabase.from("companies").select("name,owner_id")
    .eq("id", companyId).eq("is_active", true).maybeSingle();
  if (error) throw new Error("Não foi possível confirmar o acesso à unidade.");
  if (!data) return null;
  if (data.owner_id === userId) return { name: data.name as string, access: "owner" as const };
  const access = await supabase.rpc("document_mvp_can_read_candidates", { p_company_id: companyId });
  if (access.error && access.error.code !== "PGRST202" && access.error.code !== "42883") {
    throw new Error("Não foi possível verificar a concessão de leitura.");
  }
  return { name: data.name as string, access: access.data === true ? "delegated" as const : "denied" as const };
}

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

export async function getCandidateReports(companyId: string, unit: string, delegated: boolean) {
  if (delegated) {
    const pages = await Promise.all([false, true].map(async historical => {
      const rows: CandidateRow[] = [];
      const pageSize = 100;
      for (let offset = 0; ; offset += pageSize) {
        const { data, error } = await supabase.rpc("document_mvp_list_delegated_candidates", {
          p_company_id: companyId, p_historical: historical, p_offset: offset,
        });
        if (error) throw error;
        if (!Array.isArray(data)) throw new Error("Resposta inválida ao consultar candidatos.");
        rows.push(...data);
        if (data.length < pageSize) return normalizeCandidateReports(rows, unit, historical);
      }
    }));
    const reports = pages.flat();
    const ids = [...new Set(reports.map(report => report.documentId))];
    const allowed = new Set<string>();
    for (let index = 0; index < ids.length; index += 100) {
      const { data, error } = await supabase.from("documents").select("id")
        .eq("company_id", companyId).eq("provider", "onedrive").eq("is_deleted", false)
        .in("id", ids.slice(index, index + 100));
      if (error) throw error;
      for (const doc of data) allowed.add(doc.id);
    }
    return reports.filter(report => allowed.has(report.documentId));
  }

  const rows: CandidateRow[] = [];
  const pageSize = 100;
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await supabase.from("document_mvp_text_results")
      .select("document_id, period_year, period_month, evidence, parser_version, source_etag, documents(file_name, company_id, provider, is_deleted, source_etag, text_etag:metadata->text_ingestion->>source_etag)")
      .eq("company_id", companyId)
      .eq("evidence->>state", "candidate")
      .order("period_year", { ascending: false })
      .order("period_month", { ascending: false, nullsFirst: false })
      .order("document_id").order("parser_version").order("source_etag")
      .range(offset, offset + pageSize - 1);
    if (error) throw error;
    rows.push(...data);
    if (data.length < pageSize) {
      const currentRows = rows.filter(row => {
        const document = Array.isArray(row.documents) ? row.documents[0] : row.documents;
        return document?.company_id === companyId && document.provider === "onedrive" && document.is_deleted === false &&
          typeof row.source_etag === "string" && row.source_etag === document.source_etag &&
          (row.parser_version === historicalParser || row.source_etag === document.text_etag);
      });
      return normalizeCandidateReports(currentRows, unit);
    }
  }
}
