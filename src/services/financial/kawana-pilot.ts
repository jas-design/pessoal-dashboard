import type { SupabaseClient } from "@supabase/supabase-js";

const pilotRange = { p_year: 2025, p_month_from: 6, p_month_to: 8 };

function amount(value: unknown): number | null {
  if (typeof value === "string" && /^-?\d+(\.\d+)?$/.test(value)) value = Number(value);
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

export async function getKawanaPilotData(client: Pick<SupabaseClient, "rpc">) {
  const { data, error } = await client.rpc("dashboard_kawana_pilot_data", pilotRange);
  if (error || !Array.isArray(data)) throw new Error("Leitura do piloto indisponível.");

  const months = (data as Record<string, unknown>[]).flatMap(row => {
    if (!row || row.period_year !== pilotRange.p_year || typeof row.period_month !== "number" ||
        !Number.isInteger(row.period_month) || row.period_month < pilotRange.p_month_from ||
        row.period_month > pilotRange.p_month_to ||
        row.currency !== "BRL" || typeof row.source_count !== "number" ||
        !Number.isInteger(row.source_count) || row.source_count < 1 ||
        (row.data_status !== "complete" && row.data_status !== "partial")) return [];

    const revenue = amount(row.revenue);
    const expense = amount(row.expense);
    const result = amount(row.net_result);
    const categoryRows: Record<string, unknown>[] = Array.isArray(row.categories) ? row.categories : [];
    const categories = categoryRows.flatMap(item => {
      const name = typeof item?.category === "string" ? item.category.trim() : "";
      const value = amount(item?.amount);
      return name && value !== null && value >= 0 ? [{ name, value }] : [];
    });
    if (revenue === null && expense === null && result === null && !categories.length) return [];

    return [{
      month: row.period_month,
      revenue, expense, result, categories,
      currency: "BRL", sources: row.source_count,
      status: row.data_status === "complete" && revenue !== null && expense !== null && result !== null
        ? "Em revisão" : "Em revisão · parcial",
    }];
  });
  if (new Set(months.map(row => row.month)).size !== months.length) {
    throw new Error("Competência duplicada no piloto.");
  }
  return months.sort((a, b) => a.month - b.month);
}
