import supabase from "../../lib/supabase/browser";
import { getKawanaPilotData } from "../../services/financial/kawana-pilot";
import { listFinanceReviews } from "../../services/financial/review";
import { getAccessibleFinancialCompanies } from "../../services/financial/companies";
import { displayPeriod, financialOverviewTab, financialOverviewUrl, matchesPeriod, readPeriodSelection, writePeriodSelection } from "../../services/financial/period-selection";
import { loadAutomationMvpStatus } from "../documents/automation-status";

type PilotMonths = Awaited<ReturnType<typeof getKawanaPilotData>>;
const money = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const compactAxis = new Intl.NumberFormat("pt-BR", { notation: "compact", maximumFractionDigits: 1 });
const monthName = new Intl.DateTimeFormat("pt-BR", { month: "long", timeZone: "UTC" });
const label = (period: PilotMonths[number]) => {
  const month = monthName.format(new Date(Date.UTC(period.year, period.month - 1, 1)));
  return `${month.charAt(0).toUpperCase()}${month.slice(1)}/${period.year}`;
};
const periodSummary = (months: PilotMonths) => months.length === 1
  ? label(months[0]!) : `${label(months[0]!)} a ${label(months.at(-1)!)} · ${months.length} competências`;
const format = (value: number | null) => value === null ? "—" : money.format(value);

function renderTable(panel: HTMLElement, months: PilotMonths) {
  const body = panel.querySelector<HTMLTableSectionElement>("[data-pilot-rows]");
  const details = panel.querySelector("[data-pilot-categories]");
  for (const month of months) {
    const row = body?.insertRow();
    for (const value of [
      label(month), format(month.revenue), format(month.expense), format(month.result),
      month.currency, month.status, String(month.sources),
    ]) {
      if (row) row.insertCell().textContent = value;
    }
    if (!month.categories.length) continue;
    const section = document.createElement("details");
    section.className = "card";
    const summary = document.createElement("summary");
    summary.textContent = `Categorias de despesa · ${label(month)}`;
    const list = document.createElement("ul");
    for (const category of month.categories) {
      const item = document.createElement("li");
      item.textContent = `${category.name} · ${format(category.value)}`;
      list.append(item);
    }
    section.append(summary, list);
    details?.append(section);
  }
  panel.querySelector("[data-pilot-table]")?.removeAttribute("hidden");
}

async function renderDashboard(panel: HTMLElement, months: PilotMonths) {
  const keys = ["revenue", "expense", "result"] as const;
  for (const key of keys) {
    const values = months.map(month => month[key]);
    const total = values.every(value => value !== null)
      ? values.reduce((sum, value) => sum + Math.round(value * 100), 0) / 100
      : null;
    panel.querySelector(`[data-pilot-total="${key}"]`)!.textContent = format(total);
  }
  const kpis = panel.querySelector("[data-pilot-kpis]");
  kpis?.setAttribute("aria-label", `Totais · ${periodSummary(months)}`);
  kpis?.removeAttribute("hidden");
  const charts = panel.querySelector("[data-pilot-charts]");
  if (!charts) return;
  const { default: ApexCharts } = await import("apexcharts");
  const foreground = getComputedStyle(panel).getPropertyValue("--color-text-primary").trim();

  async function chart(title: string, categories: string[], series: { name: string; data: (number | null)[] }[], horizontal = false) {
    const section = document.createElement("section");
    section.className = "card";
    section.classList.toggle("kawana-pilot__category-chart", horizontal);
    const heading = document.createElement("h3");
    heading.textContent = title;
    const canvas = document.createElement("div");
    section.append(heading, canvas);
    charts!.append(section);
    const axisMoney = { formatter: (value: number) => money.format(value) };
    const denseMonths = !horizontal && categories.length > 8;
    const monthAxis = denseMonths
      ? { formatter: (value: string) => `${value.slice(0, 3)}/${value.slice(-2)}` }
      : {};
    await new ApexCharts(canvas, {
      chart: { type: "bar", height: horizontal ? 340 : 250, fontFamily: "inherit",
        foreColor: foreground, toolbar: { show: false }, animations: { enabled: false } },
      colors: ["#317564", "#405b8c"],
      dataLabels: { enabled: false },
      plotOptions: { bar: { horizontal } },
      series,
      xaxis: { categories, labels: horizontal ? axisMoney : monthAxis },
      yaxis: horizontal ? undefined : { labels: axisMoney },
      tooltip: { y: { formatter: format } },
      responsive: [{
        breakpoint: 520,
        options: horizontal
          ? { xaxis: { tickAmount: 2, labels: { formatter: (value: number) => compactAxis.format(value) } } }
          : { xaxis: { labels: { ...monthAxis, rotate: -45, rotateAlways: true, hideOverlappingLabels: denseMonths } } },
      }],
    }).render();
  }

  const flows = months.filter(month => month.revenue !== null || month.expense !== null);
  if (flows.length) await chart("Receita × Despesa por mês · BRL", flows.map(label), [
    { name: "Receita", data: flows.map(month => month.revenue) },
    { name: "Despesa", data: flows.map(month => month.expense) },
  ].filter(series => series.data.some(value => value !== null)));
  const results = months.filter(month => month.result !== null);
  if (results.length) await chart("Resultado por mês · BRL", results.map(label), [
    { name: "Resultado", data: results.map(month => month.result) },
  ]);
  for (const month of months) {
    if (!month.categories.length) continue;
    await chart(`Categorias de despesa · ${label(month)} · BRL`, month.categories.map(category => category.name), [
      { name: "Despesa", data: month.categories.map(category => category.value) },
    ], true);
  }
}

let overviewRequest: ReturnType<typeof resolveOverview> | undefined;

async function resolveOverview() {
  const url = new URL(window.location.href);
  const companies = await getAccessibleFinancialCompanies();
  const requestedId = url.searchParams.get("company");
  const legacyPilot = url.searchParams.get("pilot") === "kawana";
  const company = legacyPilot ? companies.find(item => item.name === "Kawana")
    : companies.find(item => item.id === requestedId) ??
      (requestedId === null && companies.length === 1 ? companies[0] : undefined);
  const tab = financialOverviewTab(url.searchParams);
  if (legacyPilot || (company && requestedId === null)) {
    url.searchParams.delete("pilot");
    url.searchParams.set("company", company?.id ?? "");
    if (legacyPilot) {
      url.searchParams.set("tab", "review");
      url.searchParams.delete("view");
    }
    history.replaceState(history.state, "", url);
  }
  return { url, companies, company, tab };
}

export function getFinancialOverview() {
  return overviewRequest ??= resolveOverview();
}

export async function loadFinancialOverview(loadRegular: (reviewOnly?: boolean) => Promise<void>) {
  const regular = document.querySelector<HTMLElement>("[data-regular-financial-overview]");
  const navigation = document.querySelector<HTMLElement>("[data-financial-overview-tabs]");
  const panel = document.querySelector<HTMLElement>("[data-kawana-pilot]");
  if (!regular || !navigation || !panel) return;

  try {
    const { url, company, tab } = await getFinancialOverview();
    const operations = document.querySelector<HTMLElement>("[data-financeiro-operational-nav]");
    if (operations && company) {
      operations.hidden = false;
      operations.querySelectorAll<HTMLElement>("[data-financeiro-operational-link]").forEach(link => {
        link.hidden = company.name !== "Kawana" && tab !== "operational";
      });
    }
    if (!company || tab === "operational") {
      regular.hidden = false;
      await loadRegular();
      return;
    }

    const path = navigation.dataset.path!;
    const otherPath = path === "/dashboard" ? "/financeiro" : "/dashboard";
    for (const link of navigation.querySelectorAll<HTMLAnchorElement>("[data-financial-tab]")) {
      const target = link.dataset.financialTab === "official" ? "official" : "review";
      link.href = financialOverviewUrl(url, path, company.id, target).toString();
      if (tab === target) link.setAttribute("aria-current", "page");
    }
    navigation.querySelector<HTMLAnchorElement>("[data-financial-other-view]")!.href =
      financialOverviewUrl(url, otherPath, company.id, tab).toString();
    navigation.hidden = false;

    if (tab === "official") {
      regular.hidden = false;
      await loadRegular();
      return;
    }
    document.querySelector("[data-automation-status]")?.removeAttribute("hidden");
    if (operations) void loadRegular(true);
    if (company.name === "Kawana") {
      panel.hidden = false;
      void loadKawanaPilot(panel, url);
    }
    void loadAutomationMvpStatus();
  } catch {
    regular.hidden = false;
    await loadRegular();
  }
}

async function loadKawanaPilot(panel: HTMLElement, url: URL) {
  const message = panel?.querySelector<HTMLElement>("[data-pilot-message]");
  if (!panel || !message) return;

  try {
    const { data } = await supabase.auth.getSession();
    if (!data.session) return;
    const available = await getKawanaPilotData(supabase, async (limit, offset) => {
      try {
        return await listFinanceReviews("pending_review", limit, offset);
      } catch (error) {
        if (error instanceof Error && error.name === "FinanceReviewAccessDeniedError") return { total: 0, items: [] };
        throw error;
      }
    });
    const selection = readPeriodSelection(url.searchParams);
    const select = document.querySelector<HTMLSelectElement>("#financial-period-select");
    if (select) {
      const keys = [...new Set(available.flatMap(month => [String(month.year), month.period]))].sort().reverse();
      const options = keys.map(key => new Option(displayPeriod(key), key));
      if (selection !== "all" && !keys.includes(selection)) {
        const unavailable = new Option(`${displayPeriod(selection)} · sem dados em revisão`, selection);
        unavailable.disabled = true;
        options.push(unavailable);
      }
      select.replaceChildren(new Option("Todos os períodos", "all"), ...options);
      select.value = selection;
      select.disabled = false;
      select.addEventListener("change", () => {
        const next = new URL(window.location.href);
        writePeriodSelection(next.searchParams, select.value);
        window.location.assign(next);
      });
    }
    const months = available.filter(month => matchesPeriod(month.period, selection));
    if (!months.length) {
      message.textContent = available.length ? "Sem indicadores em revisão neste período."
        : "Nenhum indicador em revisão disponível para esta sessão.";
      return;
    }
    panel.querySelector("[data-pilot-period]")!.textContent = ` · ${periodSummary(months)}`;
    if (panel.dataset.kawanaPilot === "dashboard") await renderDashboard(panel, months);
    else renderTable(panel, months);
    message.hidden = true;
  } catch {
    message.textContent = "Não foi possível carregar os indicadores em revisão.";
  }
}
