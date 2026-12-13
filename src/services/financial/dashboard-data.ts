import {
  formatMonthYear,
} from "./period-format";
import { readPeriodSelection } from "./period-selection";
import {
  financialMetricCards,
  type FinancialMetricCardDefinition,
} from "./dashboard-metric-cards";
import {
  type MonthlyFinancialSummary,
} from "./monthly-summary";
import {
  getOfficialOverview,
  type MonthlyFinancialMetrics,
} from "./monthly-metrics";
import {
  getFinancialDataMessage,
  getFinancialValueStatus,
  resolveFinancialOverview,
} from "./financial-calculations";

type MetricKey = "revenue" | "net_profit" | "net_margin" | "cash_balance";
type MetricUnit = "currency" | "percentage";
type MetricTone = "positive" | "negative" | "neutral";

export { financialMetricCards } from "./dashboard-metric-cards";

function readSelectedCompany() {
  return new URLSearchParams(window.location.search).get("company") || undefined;
}

function updateDashboardStatus(metrics: MonthlyFinancialMetrics | null) {
  const status = document.querySelector<HTMLElement>("[data-dashboard-financial-status]");

  if (status) {
    status.textContent = getFinancialDataMessage(metrics);
    status.dataset.state = metrics?.data_state ?? "missing";
  }
}

function isRealNumber(value: number | null): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function formatMetricValue(value: number | null, unit: MetricUnit) {
  if (!isRealNumber(value)) {
    return "Sem dados";
  }

  if (unit === "currency") {
    return value.toLocaleString("pt-BR", {
      style: "currency",
      currency: "BRL",
      maximumFractionDigits: 0,
    });
  }

  return `${value.toLocaleString("pt-BR", {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  })}%`;
}

function calculateVariation(current: number, previous: number, unit: MetricUnit) {
  if (unit === "percentage") {
    return current - previous;
  }

  if (previous === 0) {
    return 0;
  }

  return ((current - previous) / previous) * 100;
}

function createSparkPath(values: number[]) {
  const width = 240;
  const height = 72;

  if (values.length <= 1) {
    return `M 0 ${height / 2} L ${width} ${height / 2}`;
  }

  const max = Math.max(...values);
  const min = Math.min(...values);
  const range = Math.max(max - min, 1);

  return values
    .map((point, pointIndex) => {
      const x = (pointIndex / (values.length - 1)) * width;
      const y = height - ((point - min) / range) * (height - 6) - 3;

      return `${pointIndex === 0 ? "M" : "L"} ${x.toFixed(2)} ${y.toFixed(2)}`;
    })
    .join(" ");
}

function getMetricTone(variationValue: number): MetricTone {
  return variationValue >= 0 ? "positive" : "negative";
}

function getMetricVariation(
  definition: FinancialMetricCardDefinition,
  metrics: MonthlyFinancialMetrics,
  previousMetrics: MonthlyFinancialMetrics | null
) {
  const value = metrics[definition.key as MetricKey];

  if (definition.key === "cash_balance") {
    return {
      text: "Atualizado no período",
      tone: "neutral" as const,
    };
  }

  if (!previousMetrics || !isRealNumber(value)) {
    return null;
  }

  const previousValue = previousMetrics[definition.key as MetricKey];

  if (!isRealNumber(previousValue)) {
    return null;
  }

  const variationValue = calculateVariation(value, previousValue, definition.unit);
  const formattedVariation = Math.abs(variationValue).toLocaleString("pt-BR", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 1,
  });
  const sign = variationValue >= 0 ? "+" : "-";
  const suffix = definition.unit === "percentage" ? " p.p." : "%";

  return {
    text: `${sign}${formattedVariation}${suffix} vs ${formatMonthYear(
      previousMetrics.year,
      previousMetrics.month
    )}`,
    tone: getMetricTone(variationValue),
  };
}

function renderMetricsEmptyState(message: string) {
  const grid = document.querySelector("#dashboard-metrics-grid");

  if (!grid) {
    return;
  }

  const state = document.createElement("div");
  state.className = "metrics-grid__state";
  state.textContent = message;
  grid.replaceChildren(state);
}

function updateMetricCard(
  definition: FinancialMetricCardDefinition,
  metrics: MonthlyFinancialMetrics,
  previousMetrics: MonthlyFinancialMetrics | null,
  history: MonthlyFinancialMetrics[]
) {
  const card = document.querySelector(
    `[data-financial-metric-card="${definition.key}"]`
  );

  if (!(card instanceof HTMLElement)) {
    return;
  }

  const value = metrics[definition.key as MetricKey];
  card.hidden = !isRealNumber(value);
  const valueElement = card.querySelector("[data-financial-metric-value]");
  const statusElement = card.querySelector("[data-financial-metric-status]");
  const variationElement = card.querySelector("[data-financial-metric-variation]");
  const sparklineArea = card.querySelector("[data-financial-metric-sparkline-area]");
  const sparklineLine = card.querySelector("[data-financial-metric-sparkline-line]");
  const sparklineValues = history
    .map((historyMetric) => historyMetric[definition.key as MetricKey])
    .filter(isRealNumber);
  const sparklinePath = createSparkPath(sparklineValues);
  const variation = getMetricVariation(definition, metrics, previousMetrics);

  if (valueElement) {
    valueElement.textContent = formatMetricValue(value, definition.unit);
  }

  if (statusElement) {
    statusElement.textContent = getFinancialValueStatus(metrics, value);
    if (statusElement instanceof HTMLElement) {
      statusElement.dataset.state = metrics.data_state;
    }
  }

  if (variationElement instanceof HTMLElement) {
    variationElement.hidden = !variation;
    variationElement.classList.remove("is-positive", "is-negative", "is-neutral");

    if (variation) {
      variationElement.textContent = variation.text;
      variationElement.classList.add(`is-${variation.tone}`);
    }
  }

  if (sparklineArea) {
    sparklineArea.setAttribute("d", `${sparklinePath} L 240 72 L 0 72 Z`);
    const sparkline = sparklineArea.closest<HTMLElement>(".metric-card__sparkline");
    if (sparkline) sparkline.hidden = sparklineValues.length < 2;
  }

  if (sparklineLine) {
    sparklineLine.setAttribute("d", sparklinePath);
  }
}

function updateMetricCards(
  metrics: MonthlyFinancialMetrics,
  previousMetrics: MonthlyFinancialMetrics | null,
  history: MonthlyFinancialMetrics[]
) {
  financialMetricCards.forEach((definition) => {
    updateMetricCard(definition, metrics, previousMetrics, history);
  });
}

function updateRevenueExpenseChart(history: MonthlyFinancialMetrics[]) {
  const points = history.map(metrics => resolveFinancialOverview(metrics));
  const latest = points.at(-1);
  const totals = {
    revenue: latest?.revenue ?? null, expenses: latest?.expenses ?? null, net_profit: latest?.netProfit ?? null,
  };
  for (const [metric, value] of Object.entries(totals)) {
    const target = document.querySelector(`[data-financeiro-value="revenue_expense_${metric}"]`);
    if (target) target.textContent = formatMetricValue(value, "currency");
  }
  window.dispatchEvent(
    new CustomEvent("revenue-expense-data", {
      detail: {
        labels: history.map(item => formatMonthYear(item.year, item.month)),
        revenues: points.map(point => point.revenue),
        expenses: points.map(point => point.expenses),
      },
    })
  );
}

function updateMonthlyFinancialSummary(metrics: MonthlyFinancialMetrics | null) {
  const overview = resolveFinancialOverview(metrics);

  window.dispatchEvent(
    new CustomEvent("monthly-financial-summary-data", {
      detail: metrics
        ? {
            revenue: overview.revenue,
            expenses: overview.expenses,
            net_profit: overview.netProfit,
          }
        : null,
    })
  );
}

function updateFinancialSummarySections(summary: MonthlyFinancialSummary | null) {
  window.dispatchEvent(
    new CustomEvent("financial-monthly-summary-data", {
      detail: summary
        ? {
            accounts_receivable: summary.accounts_receivable,
            accounts_receivable_open_count: summary.accounts_receivable_open_count,
            accounts_payable: summary.accounts_payable,
            accounts_payable_open_count: summary.accounts_payable_open_count,
            current_ratio: summary.current_ratio,
            debt_ratio: summary.debt_ratio,
          }
        : null,
    })
  );
}

function clearFinancialDashboard(summary: MonthlyFinancialSummary | null = null) {
  updateRevenueExpenseChart([]);
  updateMonthlyFinancialSummary(null);
  updateFinancialSummarySections(summary);
}

export async function loadFinancialDashboard() {
  const official = document.querySelector<HTMLElement>("[data-dashboard-official]");
  try {
    const companyId = readSelectedCompany();
    if (!companyId) {
      renderMetricsEmptyState("Selecione uma unidade");
      const status = document.querySelector<HTMLElement>("[data-dashboard-financial-status]");
      if (status) status.textContent = "Selecione uma unidade para consultar dados publicados.";
      clearFinancialDashboard();
      return;
    }
    const selection = readPeriodSelection(new URLSearchParams(window.location.search));
    const { metrics, history, previousMonth } = await getOfficialOverview(companyId, selection);
    if (metrics?.data_state !== "approved") {
      if (official) official.hidden = true;
      if (metrics?.data_state === "pending") updateDashboardStatus(metrics);
      else {
        const status = document.querySelector<HTMLElement>("[data-dashboard-financial-status]");
        if (status) status.textContent = "Sem publicação oficial no período selecionado.";
      }
      return;
    }

    if (official) official.hidden = false;
    updateMetricCards(metrics, previousMonth, history);
    updateDashboardStatus(metrics);
    updateRevenueExpenseChart(history);
    updateMonthlyFinancialSummary(metrics);
    updateFinancialSummarySections(null);
  } catch (error) {
    console.error(
      "Erro ao buscar métricas:",
      error instanceof Error ? error.message : error
    );
    updateDashboardStatus(null);
    renderMetricsEmptyState("Não foi possível carregar as métricas.");
    const status = document.querySelector<HTMLElement>("[data-dashboard-financial-status]");
    if (status) status.textContent = "Não foi possível consultar a publicação oficial.";
    clearFinancialDashboard();
  }
}
