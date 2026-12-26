import supabase from "../../lib/supabase/browser";
import { getKawanaPilotData } from "../../services/financial/kawana-pilot";

type PilotMonths = Awaited<ReturnType<typeof getKawanaPilotData>>;
const money = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const compactAxis = new Intl.NumberFormat("pt-BR", { notation: "compact", maximumFractionDigits: 1 });
const monthList = new Intl.ListFormat("pt-BR");
const pilotMonthLabels: Record<number, string> = { 6: "Junho/2025", 7: "Julho/2025", 8: "Agosto/2025" };
const label = (month: number) => pilotMonthLabels[month]!;
const format = (value: number | null) => value === null ? "—" : money.format(value);

function renderTable(panel: HTMLElement, months: PilotMonths) {
  const body = panel.querySelector<HTMLTableSectionElement>("[data-pilot-rows]");
  const details = panel.querySelector("[data-pilot-categories]");
  for (const month of months) {
    const row = body?.insertRow();
    for (const value of [
      label(month.month), format(month.revenue), format(month.expense), format(month.result),
      month.currency, month.status, String(month.sources),
    ]) {
      if (row) row.insertCell().textContent = value;
    }
    if (!month.categories.length) continue;
    const section = document.createElement("details");
    section.className = "card";
    const summary = document.createElement("summary");
    summary.textContent = `Categorias de despesa · ${label(month.month)}`;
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
  kpis?.setAttribute("aria-label", `Totais · ${monthList.format(months.map(month => label(month.month)))}`);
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
    await new ApexCharts(canvas, {
      chart: { type: "bar", height: horizontal ? 340 : 250, fontFamily: "inherit",
        foreColor: foreground, toolbar: { show: false }, animations: { enabled: false } },
      colors: ["#317564", "#405b8c"],
      dataLabels: { enabled: false },
      plotOptions: { bar: { horizontal } },
      series,
      xaxis: { categories, ...(horizontal ? { labels: axisMoney } : {}) },
      yaxis: horizontal ? undefined : { labels: axisMoney },
      tooltip: { y: { formatter: format } },
      responsive: [{
        breakpoint: 520,
        options: horizontal
          ? { xaxis: { tickAmount: 2, labels: { formatter: (value: number) => compactAxis.format(value) } } }
          : { xaxis: { labels: { rotate: -45, rotateAlways: true, hideOverlappingLabels: false } } },
      }],
    }).render();
  }

  const flows = months.filter(month => month.revenue !== null || month.expense !== null);
  if (flows.length) await chart("Receita × Despesa por mês · BRL", flows.map(month => label(month.month)), [
    { name: "Receita", data: flows.map(month => month.revenue) },
    { name: "Despesa", data: flows.map(month => month.expense) },
  ].filter(series => series.data.some(value => value !== null)));
  const results = months.filter(month => month.result !== null);
  if (results.length) await chart("Resultado por mês · BRL", results.map(month => label(month.month)), [
    { name: "Resultado", data: results.map(month => month.result) },
  ]);
  for (const month of months) {
    if (!month.categories.length) continue;
    await chart(`Categorias de despesa · ${label(month.month)} · BRL`, month.categories.map(category => category.name), [
      { name: "Despesa", data: month.categories.map(category => category.value) },
    ], true);
  }
}

export async function loadKawanaPilot() {
  const panel = document.querySelector<HTMLElement>("[data-kawana-pilot]:not([hidden])");
  const message = panel?.querySelector<HTMLElement>("[data-pilot-message]");
  if (!panel || !message) return;

  try {
    const { data } = await supabase.auth.getSession();
    if (!data.session) return;
    const months = await getKawanaPilotData(supabase);
    if (!months.length) {
      message.textContent = "Nenhum dado do piloto disponível para esta sessão.";
      return;
    }
    panel.querySelector("[data-pilot-period]")!.textContent = ` · ${monthList.format(months.map(month => label(month.month)))}`;
    if (panel.dataset.kawanaPilot === "dashboard") await renderDashboard(panel, months);
    else renderTable(panel, months);
    message.hidden = true;
  } catch {
    message.textContent = "Não foi possível carregar o piloto financeiro.";
  }
}
