import { getAutomationStatus, getDocumentCoverageByCategory, listCandidateReaderMembers, setCandidateReader } from "../../services/documents/automation-status";
import {
  buildExpenseCategoryChart,
  buildReviewCharts,
  selectMorganStanleyPositions,
  type ReviewExpenseCategory,
  type ReviewIndicator,
} from "../../services/documents/review-indicators";
import { getUnitFinancialData } from "../../services/financial/monthly-metrics";
import { displayPeriod, matchesPeriod, readPeriodSelection } from "../../services/financial/period-selection";
import { loadDashboardTexts } from "./dashboard-texts";

const labels: Record<string, string> = {
  net_revenue: "Receita líquida",
  total_expense: "Despesas totais",
  net_result: "Resultado líquido",
  cash_balance: "Saldo de caixa informado",
  equity: "Patrimônio líquido informado",
  investment_gross_balance: "Saldo bruto de investimentos informado",
  investment_consolidated_balance: "Saldo consolidado de investimentos",
  cash_and_automatic_investments_balance: "Conta corrente e aplicações automáticas",
  investment_equity_gross_subtotal: "Subtotal bruto de ações",
  taxable_income: "Rendimentos tributáveis",
  tax_withheld: "Imposto retido",
  income_tax_due: "Imposto devido",
  income_tax_balance_due: "Saldo de imposto a pagar",
  tax_refund: "Imposto a restituir",
  net_worth: "Patrimônio líquido",
  consolidated_wealth: "Patrimônio consolidado",
  operating_expense: "Despesas operacionais",
  investment_account_value: "Valor da conta de investimentos",
  offshore_statement_total_value: "Valor total da posição do extrato",
  offshore_cash_availability: "Disponibilidades do extrato",
  offshore_fixed_income_and_preferreds: "Renda fixa e preferenciais",
  offshore_mutual_funds: "Fundos de investimento",
  expense: "Despesas",
  revenue: "Receita",
  cash_available: "Saldo",
  all: "Relatório",
};
const periodKinds: Record<string, string> = {
  annual: "Ano-calendário",
  monthly: "Competência mensal",
  cumulative: "Acumulado",
  position: "Posição patrimonial",
};
const reviewProfiles: Record<string, { title: string; metrics: string[] }> = {
  Kawana: { title: "Despesas e resultado · em revisão", metrics: ["expense", "total_expense", "net_result"] },
  "FSC PF": { title: "Patrimônio e investimentos · em revisão", metrics: ["investment_account_value", "investment_consolidated_balance", "cash_and_automatic_investments_balance", "investment_equity_gross_subtotal"] },
  "FSC Consolidado": { title: "Patrimônio · em revisão", metrics: ["net_worth", "consolidated_wealth"] },
  "FSC Offshore": { title: "Morgan Stanley · em revisão", metrics: [
    "offshore_statement_total_value", "offshore_cash_availability", "offshore_fixed_income_and_preferreds",
    "offshore_mutual_funds",
  ] },
  "IRPF - FSC": { title: "Rendimentos e imposto de renda · em revisão", metrics: ["taxable_income", "income_tax_due", "tax_withheld"] },
  Tributário: { title: "Impostos por exercício · em revisão", metrics: ["income_tax_due", "income_tax_balance_due", "tax_refund"] },
  Lábia: { title: "Cobertura documental da Lábia", metrics: ["net_revenue", "operating_expense", "net_result"] },
};
function metricLabel(metric: string, currency: "BRL" | "USD") {
  const label = labels[metric] ?? metric;
  return metric === "net_worth" || metric === "consolidated_wealth"
    ? `${label} ${currency === "BRL" ? "Brasil" : "Offshore"}` : label;
}

function moneyFormatter(currency: "BRL" | "USD", compact = false) {
  return new Intl.NumberFormat("pt-BR", {
    style: "currency", currency, currencyDisplay: currency === "USD" ? "code" : "symbol",
    ...(compact ? { notation: "compact", maximumFractionDigits: 2 } : {}),
  });
}

async function renderReviewCharts(
  container: HTMLElement,
  kpis: HTMLElement,
  rows: ReviewIndicator[],
  priority: string[],
  maxCharts: number,
  compact: boolean,
) {
  const charts = buildReviewCharts(rows, priority);
  const cards = charts.flatMap(chart => chart.series.slice(0, 3).flatMap(series => {
    const index = series.values.findLastIndex(value => value !== null);
    const amount = series.values[index];
    if (amount == null) return [];
    const card = document.createElement("div");
    const title = document.createElement("span");
    title.textContent = metricLabel(series.metric, chart.currency);
    const value = document.createElement("strong");
    const approximate = rows.some(row => row.metric === series.metric && row.periodKey === chart.periods[index] &&
      row.currency === chart.currency && row.periodKind === chart.periodKind && row.displayUnit > 1);
    value.textContent = `${approximate ? "≈ " : ""}${moneyFormatter(chart.currency, true).format(amount)}`;
    const date = document.createElement("small");
    date.textContent = `${displayPeriod(chart.periods[index]!)} · ${chart.currency}`;
    card.append(title, value, date);
    return [card];
  }));
  kpis.replaceChildren(...cards.slice(0, 4));
  kpis.hidden = !cards.length;
  if (!charts.length || !maxCharts) return;

  const { default: ApexCharts } = await import("apexcharts");
  const styles = getComputedStyle(document.documentElement);
  for (const chart of charts.slice(0, maxCharts)) {
    const section = document.createElement("section");
    const title = document.createElement("h3");
    title.textContent = `${periodKinds[chart.periodKind]} · ${chart.currency}`;
    const canvas = document.createElement("div");
    canvas.setAttribute("aria-label", title.textContent);
    section.append(title, canvas);
    container.append(section);
    container.hidden = false;
    const format = moneyFormatter(chart.currency, true);
    const series = (compact ? chart.series.slice(0, 3) : chart.series).map(metric => ({
      name: metricLabel(metric.metric, chart.currency), data: metric.values,
    }));
    const graph = new ApexCharts(canvas, {
      chart: { type: "bar", height: 240, toolbar: { show: false }, fontFamily: "inherit",
        foreColor: styles.getPropertyValue("--color-text-primary").trim() || styles.color },
      colors: ["#405b8c", "#317564", "#906831", "#76557d", "#546675"],
      series,
      xaxis: { categories: chart.periods.map(displayPeriod), labels: { hideOverlappingLabels: true } },
      yaxis: { labels: { formatter: (value: number) => format.format(value) } },
      tooltip: { y: { formatter: (value: number) => moneyFormatter(chart.currency).format(value) } },
      plotOptions: { bar: { columnWidth: chart.periods.length === 1 ? "35%" : "62%", borderRadius: 2 } },
      dataLabels: { enabled: false },
      legend: { showForSingleSeries: true },
    });
    try {
      await graph.render();
    } catch {
      section.textContent = "Gráfico indisponível. Consulte os valores na tabela.";
    }
  }
}

async function renderExpenseCategoryChart(container: HTMLElement, rows: ReviewExpenseCategory[]) {
  const chart = buildExpenseCategoryChart(rows);
  if (!chart) return;
  const { default: ApexCharts } = await import("apexcharts");
  const styles = getComputedStyle(document.documentElement);
  const section = document.createElement("section");
  const title = document.createElement("h3");
  title.textContent = `Composição das despesas · ${chart.currency}`;
  const canvas = document.createElement("div");
  canvas.setAttribute("aria-label", title.textContent);
  section.append(title, canvas);
  container.append(section);
  container.hidden = false;
  const compact = moneyFormatter(chart.currency, true);
  const graph = new ApexCharts(canvas, {
    chart: { type: "bar", height: 260, stacked: true, toolbar: { show: false }, fontFamily: "inherit",
      foreColor: styles.getPropertyValue("--color-text-primary").trim() || styles.color },
    colors: ["#405b8c", "#317564", "#906831", "#76557d", "#546675", "#9a9a91"],
    series: chart.series.map(series => ({ name: series.category, data: series.values })),
    xaxis: { categories: chart.periods.map(displayPeriod), labels: { hideOverlappingLabels: true } },
    yaxis: { labels: { formatter: (value: number) => compact.format(value) } },
    tooltip: { y: { formatter: (value: number) => moneyFormatter(chart.currency).format(value) } },
    plotOptions: { bar: { columnWidth: chart.periods.length === 1 ? "35%" : "62%", borderRadius: 2 } },
    dataLabels: { enabled: false },
    legend: { position: "bottom" },
  });
  try {
    await graph.render();
  } catch {
    section.textContent = "Composição das despesas indisponível.";
  }
}

function enableCandidateReaderManagement(companyId: string, companyName: string) {
  const panel = document.querySelector<HTMLDetailsElement>("[data-automation-reader-admin]");
  const form = panel?.querySelector<HTMLFormElement>("[data-automation-reader-form]");
  const select = form?.querySelector<HTMLSelectElement>("select[name=reader]");
  const feedback = panel?.querySelector<HTMLElement>("[data-automation-reader-status]");
  if (!panel || !form || !select || !feedback) return;
  panel.hidden = false;
  let loading = false;
  panel.addEventListener("toggle", async () => {
    if (!panel.open || loading || select.options.length > 1) return;
    loading = true;
    try {
      const members = await listCandidateReaderMembers(companyId);
      for (const member of members) {
        select.add(new Option(`${member.role} · conta final ${member.user_id.slice(-8)}`, member.user_id));
      }
      feedback.textContent = members.length ? "Esta concessão permite consultar os candidatos desta unidade." : "Nenhuma conta vinculada nesta unidade.";
    } catch {
      feedback.textContent = "Não foi possível consultar as contas vinculadas.";
    } finally {
      loading = false;
    }
  });
  form.addEventListener("submit", async event => {
    event.preventDefault();
    const action = event.submitter;
    if (!(action instanceof HTMLButtonElement) || !["grant", "revoke"].includes(action.value) || !select.value) return;
    const grant = action.value === "grant";
    const label = select.selectedOptions[0]?.textContent ?? "";
    if (!window.confirm(`${grant ? "Conceder" : "Revogar"} leitura para ${label} em ${companyName}?`)) return;
    const delegateId = select.value;
    const buttons = [...form.querySelectorAll<HTMLButtonElement>("button")];
    buttons.forEach(button => { button.disabled = true; });
    try {
      await setCandidateReader(companyId, delegateId, grant);
      feedback.textContent = grant ? "Leitura concedida para esta unidade." : "Leitura revogada para esta unidade.";
    } catch {
      feedback.textContent = "Não foi possível confirmar a alteração de leitura.";
    } finally {
      buttons.forEach(button => { button.disabled = false; });
    }
  });
}

export async function loadAutomationMvpStatus() {
  const coverage = document.querySelector<HTMLElement>("[data-automation-coverage]");
  const status = document.querySelector<HTMLElement>("[data-automation-candidate-status]");
  const textsStatus = document.querySelector<HTMLElement>("[data-dashboard-texts-status]");
  const list = document.querySelector<HTMLElement>("[data-automation-candidates]");
  const kpis = document.querySelector<HTMLElement>("[data-automation-review-kpis]");
  const candidateDetails = document.querySelector<HTMLDetailsElement>("[data-automation-candidate-details]");
  const positionCharts = document.querySelector<HTMLElement>("[data-automation-position-charts]");
  const profileTitle = document.querySelector<HTMLElement>("[data-automation-profile-title]");
  const documentaryChart = document.querySelector<HTMLElement>("[data-automation-documentary-chart]");
  const details = document.querySelector<HTMLDetailsElement>("[data-automation-category-details]");
  const categoryStatus = document.querySelector<HTMLElement>("[data-automation-category-status]");
  const categoryTable = document.querySelector<HTMLTableElement>("[data-automation-category-table]");
  const categoryBody = categoryTable?.tBodies[0];
  if (!coverage || !status || !list || !kpis || !candidateDetails ||
      !positionCharts || !details || !categoryStatus || !categoryTable || !categoryBody) return;
  const params = new URLSearchParams(window.location.search);
  const company = params.get("company") || undefined;
  const documentsLink = document.querySelector<HTMLAnchorElement>("[data-automation-documents-link]");
  if (documentsLink && company) {
    documentsLink.href = `/documentos/?${new URLSearchParams({ company, priority: "text" })}`;
  }
  if (!company) {
    coverage.textContent = "Selecione uma unidade para consultar a cobertura.";
    status.textContent = "Selecione uma unidade para consultar os dados em revisão.";
    return;
  }
  const selection = readPeriodSelection(params);
  const { unit: reviewUnit, reports, dres } = await getUnitFinancialData(company);
  if (!reviewUnit) {
    status.textContent = "Unidade indisponível ou sessão sem acesso.";
    if (textsStatus) textsStatus.textContent = status.textContent;
    coverage.textContent = status.textContent;
    return;
  }
  const profile = reviewProfiles[reviewUnit.name];
  void loadDashboardTexts(company, selection, reviewUnit.name === "Lábia", dres, reviewUnit.access !== "denied");
  const operationalView = ["receber", "pagar", "movimentacoes"].includes(params.get("view") ?? "");
  document.querySelectorAll<HTMLElement>("[data-financeiro-operational-link]").forEach(link => {
    link.hidden = reviewUnit.name !== "Kawana" && !operationalView;
  });
  if (reviewUnit.access === "owner") enableCandidateReaderManagement(company, reviewUnit.name);
  if (profile && profileTitle) profileTitle.textContent = profile.title;
  const count = new Intl.NumberFormat("pt-BR");
  const coverageRequest = getAutomationStatus(company).then(result => {
      const date = result.latest ? new Date(result.latest).toLocaleString("pt-BR") : "sem atualização registrada";
      coverage.textContent = `${count.format(result.classified)} de ${count.format(result.total)} documentos classificados. ${count.format(result.withText)} com texto. Última atualização do catálogo: ${date}.`;
    }).catch(() => { coverage.textContent = "Não foi possível carregar a cobertura."; });
  if (company) {
    let categoryRequest: ReturnType<typeof getDocumentCoverageByCategory> | undefined;
    const loadCategories = () => categoryRequest ??= getDocumentCoverageByCategory(company).catch(error => {
      categoryRequest = undefined;
      throw error;
    });
    if (reviewUnit.name === "Lábia" && documentaryChart) {
      void loadCategories().then(groups => {
        const charts = new Map<string, number>();
        for (const group of groups) {
          if (selection === "all" || selection.slice(0, 4) === group.year) {
            charts.set(group.year, (charts.get(group.year) ?? 0) + group.count);
          }
        }
        if (!charts.size) return;
        const title = document.createElement("h4");
        title.textContent = "Documentos por ano";
        const rows = document.createElement("ul");
        const maximum = Math.max(...charts.values());
        for (const [year, total] of charts) {
          const row = document.createElement("li");
          const bar = document.createElement("meter");
          bar.max = maximum;
          bar.value = total;
          bar.setAttribute("aria-label", `${year}, ${total} documentos`);
          row.append(`${year} · ${count.format(total)} `, bar);
          rows.append(row);
        }
        documentaryChart.replaceChildren(title, rows);
        documentaryChart.hidden = false;
      }).catch(() => {
        documentaryChart.textContent = "Não foi possível consultar a distribuição documental.";
        documentaryChart.hidden = false;
      });
    }
    let loadingCategories = false;
    details.addEventListener("toggle", async () => {
      if (!details.open || loadingCategories || !categoryTable.hidden) return;
      loadingCategories = true;
      categoryStatus.textContent = "Carregando contagens…";
      try {
        const groups = await loadCategories();
        for (const group of groups) {
          const row = categoryBody.insertRow();
          row.insertCell().textContent = group.year;
          const categoryCell = row.insertCell();
          if (group.year === "Sem ano" || group.category === "Sem categoria") {
            categoryCell.textContent = group.category;
          } else {
            const link = document.createElement("a");
            const search = new URLSearchParams({ company, year: group.year, category: group.category });
            link.href = `/documentos/?${search}`;
            link.textContent = group.category;
            categoryCell.append(link);
          }
          row.insertCell().textContent = count.format(group.count);
        }
        categoryTable.hidden = groups.length === 0;
        categoryStatus.textContent = groups.length ? "" : "Sem documentos para a unidade selecionada.";
      } catch {
        categoryStatus.textContent = "Não foi possível carregar as contagens.";
      } finally {
        loadingCategories = false;
      }
    });
  } else {
    categoryStatus.textContent = "Selecione uma unidade para consultar as contagens.";
  }
  if (reviewUnit.name === "Kawana" && document.querySelector("[data-kawana-pilot]:not([hidden])")) {
    if (profileTitle) profileTitle.textContent = "Documentos e acesso";
    status.hidden = true;
    await coverageRequest;
    return;
  }
  if (reviewUnit.access === "denied") {
    status.textContent = "Aguardando concessão de leitura dos indicadores em revisão desta unidade.";
    await coverageRequest;
    return;
  }
  if (!reports) {
    status.textContent = "Não foi possível consultar os candidatos em revisão.";
    await coverageRequest;
    return;
  }

  const rows = reports.flatMap(report => report.facts)
    .filter(fact => matchesPeriod(fact.periodKey, selection))
    .sort((a, b) => b.periodKey.localeCompare(a.periodKey));
  const expenseCategories = reports.flatMap(report => report.expenseCategories)
    .filter(category => matchesPeriod(category.periodKey, selection));
  list.replaceChildren(...rows.map(fact => {
    const tr = document.createElement("tr");
    const formatted = moneyFormatter(fact.currency).format(fact.amount);
    for (const text of [fact.period, metricLabel(fact.metric, fact.currency),
      `${fact.displayUnit > 1 ? "≈ " : ""}${formatted}`, `${fact.fileName} · ${fact.reference}`]) {
      tr.insertCell().textContent = text;
    }
    return tr;
  }));
  status.textContent = rows.length ? ""
    : reviewUnit.name === "Lábia" ? "Moeda de apresentação das DREs pendente."
      : "Sem indicadores em revisão neste período.";
  status.hidden = rows.length > 0;
  candidateDetails.hidden = !rows.length;

  const isDashboard = positionCharts.closest<HTMLElement>("[data-automation-status]")?.dataset.dashboardOverview === "true";
  const chartBudget = isDashboard && reviewUnit.name === "Kawana" ? 1 : 2;
  try {
    const chartRows = reviewUnit.name === "FSC Offshore" ? selectMorganStanleyPositions(rows) : rows;
    await renderReviewCharts(positionCharts, kpis, chartRows, profile?.metrics ?? [], chartBudget, isDashboard);
    if (reviewUnit.name === "Kawana") await renderExpenseCategoryChart(positionCharts, expenseCategories);
  } catch {
    status.hidden = false;
    status.textContent = "Gráfico indisponível. Consulte os valores na tabela.";
  }
  await coverageRequest;
}
