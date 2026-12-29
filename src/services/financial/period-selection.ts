export type PeriodSource = "official" | "review" | "catalog" | "document";

export interface PeriodOption {
  key: string;
  sources: PeriodSource[];
}

export function periodKey(year: unknown, month?: unknown, day?: unknown) {
  const y = String(year ?? "");
  if (!/^(?:19|20)\d{2}$/.test(y)) return "";
  if (month === undefined || month === null || month === "") return y;
  if (!/^(?:0?[1-9]|1[0-2])$/.test(String(month))) return "";
  const m = Number(month);
  if (!Number.isInteger(m) || m < 1 || m > 12) return "";
  const key = `${y}-${String(m).padStart(2, "0")}`;
  if (day === undefined || day === null || day === "") return key;
  if (!/^(?:0?[1-9]|[12]\d|3[01])$/.test(String(day))) return "";
  const d = Number(day);
  const lastDay = new Date(Date.UTC(Number(y), m, 0)).getUTCDate();
  return Number.isInteger(d) && d >= 1 && d <= lastDay ? `${key}-${String(d).padStart(2, "0")}` : "";
}

export function readPeriodSelection(params: URLSearchParams) {
  const selection = params.get("period");
  if (selection === "all") return "all";
  if (selection === null) return periodKey(params.get("year"), params.get("month")) || "all";
  const [year, month, day] = selection.split("-");
  return periodKey(year, month, day) === selection ? selection : "all";
}

export function writePeriodSelection(params: URLSearchParams, key: string) {
  const [year, month] = key === "all" ? [] : key.split("-");
  if (key === "all") params.delete("period");
  else params.set("period", key);
  if (year) params.set("year", year);
  else params.delete("year");
  if (month) params.set("month", String(Number(month)));
  else params.delete("month");
}

export function matchesPeriod(key: string, selection: string) {
  return selection === "all" || key === selection || key.startsWith(`${selection}-`);
}

export function financialOverviewTab(params: URLSearchParams): "official" | "review" | "operational" {
  if (params.get("pilot") === "kawana") return "review";
  if (["receber", "pagar", "movimentacoes"].includes(params.get("view") ?? "")) return "operational";
  return params.get("tab") === "official" ? "official" : "review";
}

export function financialOverviewUrl(current: URL, path: string, companyId: string, tab: "official" | "review") {
  const url = new URL(current);
  url.pathname = path;
  url.searchParams.delete("pilot");
  url.searchParams.delete("view");
  url.searchParams.set("company", companyId);
  url.searchParams.set("tab", tab);
  return url;
}

export function combinePeriods(sources: Record<PeriodSource, Iterable<string>>) {
  const options = new Map<string, PeriodSource[]>();
  for (const [source, keys] of Object.entries(sources) as [PeriodSource, Iterable<string>][]) {
    for (const key of new Set(keys)) {
      if (!key) continue;
      const tags = options.get(key) ?? [];
      tags.push(source);
      options.set(key, tags);
    }
  }
  return [...options.entries()].sort(([a], [b]) => b.localeCompare(a))
    .map(([key, sources]): PeriodOption => ({ key, sources }));
}

export function displayPeriod(key: string) {
  const [year, month, day] = key.split("-");
  return day ? `${day}/${month}/${year}` : month ? `${month}/${year}` : year;
}

export function readLabiaDreContext(text: string) {
  const preview = text.toLocaleLowerCase("pt-BR").replace(/\s+/g, " ");
  if (!preview.includes("demonstração do resultado")) return null;
  if (preview.includes("01/01/2026 - 31/07/2026") && preview.includes("exercício em 31/07/2026")) {
    return { key: "2026-07", label: "Acumulado de 01/01/2026 a 31/07/2026" };
  }
  if (preview.includes("exercício em 31/12/2025")) {
    return { key: "2025", label: "Exercício encerrado em 31/12/2025" };
  }
  return { key: "", label: "" };
}
