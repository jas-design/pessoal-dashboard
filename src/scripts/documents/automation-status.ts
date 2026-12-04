import { getAutomationCandidates, getAutomationStatus, getDocumentCoverageByCategory, getHistoricalReview } from "../../services/documents/automation-status";
import supabase from "../../lib/supabase/browser";

const labels: Record<string, string> = {
  net_revenue: "Receita líquida",
  total_expense: "Despesas totais",
  net_result: "Resultado líquido",
  cash_balance: "Saldo de caixa informado",
  equity: "Patrimônio líquido informado",
  investment_gross_balance: "Saldo bruto de investimentos informado",
  investment_equity_gross_subtotal: "Subtotal bruto de ações",
  taxable_income: "Rendimentos tributáveis",
  tax_withheld: "Imposto retido",
  income_tax_due: "Imposto devido",
  income_tax_balance_due: "Saldo de imposto a pagar",
  tax_refund: "Imposto a restituir",
  net_worth: "Patrimônio líquido consolidado",
  operating_expense: "Despesas operacionais",
  investment_account_value: "Valor da conta de investimentos",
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
const reviewReasons: Record<string, string> = {
  unsupported_layout_or_period: "Layout ou competência fora do contrato",
  ambiguous_combined_period: "Competência ambígua na aba consolidada",
  ambiguous_revenue_source: "Mais de uma origem de receita",
  revenue_reconciliation_missing: "Origem ou conciliação não confirmada",
  expense_reconciliation_missing: "Conciliação não confirmada",
  result_reconciliation_missing: "Conciliação não confirmada",
  bank_reconciliation_required: "Conciliação bancária pendente",
};

function renderHistoricalCharts(container: HTMLElement, reports: { period: string; facts: { metric: string; amount: number; approximate?: boolean }[] }[], currency: Intl.NumberFormat) {
  const metrics = new Set(reports.flatMap(report => report.facts.map(fact => fact.metric)));
  container.replaceChildren(...Array.from(metrics, metric => {
    const chart = document.createElement("section");
    const title = document.createElement("h4");
    title.textContent = `${labels[metric] ?? metric} · em revisão`;
    const points = reports.slice().reverse().map(report => ({ report, values: report.facts.filter(fact => fact.metric === metric) }));
    const scale = Math.max(1, ...points.flatMap(({ values }) => values.map(value => Math.abs(value.amount))));
    const bars = document.createElement("ul");
    for (const { report, values } of points) {
      const row = document.createElement("li");
      const period = document.createElement("span");
      period.textContent = report.period;
      const track = document.createElement("span");
      track.className = "historical-review-track";
      track.setAttribute("aria-hidden", "true");
      const bar = document.createElement("span");
      const value = document.createElement("span");
      const amount = values.length === 1 ? values[0]!.amount : null;
      if (amount !== null) {
        bar.style.width = `${Math.abs(amount) / scale * 50}%`;
        bar.dataset.sign = amount < 0 ? "negative" : "positive";
        track.append(bar);
      }
      value.textContent = amount === null ? "Pendente" :
        `${values[0]?.approximate ? "≈ " : ""}${currency.format(amount)}`;
      row.append(period, track, value);
      bars.append(row);
    }
    chart.append(title, bars);
    return chart;
  }));
  container.hidden = metrics.size === 0;
}

export async function loadAutomationMvpStatus() {
  const coverage = document.querySelector<HTMLElement>("[data-automation-coverage]");
  const status = document.querySelector<HTMLElement>("[data-automation-candidate-status]");
  const list = document.querySelector<HTMLElement>("[data-automation-candidates]");
  const historical = document.querySelector<HTMLElement>("[data-automation-historical]");
  const historicalStatus = document.querySelector<HTMLElement>("[data-automation-historical-status]");
  const historicalCharts = document.querySelector<HTMLElement>("[data-automation-historical-charts]");
  const positionCharts = document.querySelector<HTMLElement>("[data-automation-position-charts]");
  const filters = document.querySelector<HTMLFieldSetElement>("[data-automation-review-filters]");
  const year = document.querySelector<HTMLSelectElement>("[data-automation-review-year]");
  const month = document.querySelector<HTMLSelectElement>("[data-automation-review-month]");
  const details = document.querySelector<HTMLDetailsElement>("[data-automation-category-details]");
  const categoryStatus = document.querySelector<HTMLElement>("[data-automation-category-status]");
  const categoryTable = document.querySelector<HTMLTableElement>("[data-automation-category-table]");
  const categoryBody = categoryTable?.tBodies[0];
  if (!coverage || !status || !list || !historical || !historicalStatus || !historicalCharts ||
      !positionCharts || !filters || !year || !month || !details || !categoryStatus || !categoryTable || !categoryBody) return;
  const params = new URLSearchParams(window.location.search);
  const company = params.get("company") || undefined;
  const documentsLink = document.querySelector<HTMLAnchorElement>("[data-automation-documents-link]");
  if (documentsLink && company) {
    documentsLink.href = `/documentos/?${new URLSearchParams({ company, priority: "text" })}`;
  }
  const { data, error } = await supabase.auth.getSession();
  if (error || !data.session) {
    coverage.textContent = "Entre para consultar seus documentos.";
    status.textContent = "Sessão autenticada necessária.";
    historicalStatus.textContent = "Entre para consultar os relatórios históricos.";
    return;
  }
  const count = new Intl.NumberFormat("pt-BR");
  const coverageRequest = getAutomationStatus(company).then(result => {
      const date = result.latest ? new Date(result.latest).toLocaleString("pt-BR") : "sem atualização registrada";
      coverage.textContent = `${count.format(result.classified)} de ${count.format(result.total)} documentos classificados. ${count.format(result.withText)} com texto. Última atualização do catálogo: ${date}.`;
    }).catch(() => { coverage.textContent = "Não foi possível carregar a cobertura."; });
  if (company) {
    let loadingCategories = false;
    details.addEventListener("toggle", async () => {
      if (!details.open || loadingCategories || !categoryTable.hidden) return;
      loadingCategories = true;
      categoryStatus.textContent = "Carregando contagens…";
      try {
        const groups = await getDocumentCoverageByCategory(company);
        const years = [...new Set(groups.map(group => group.year).filter(value => /^\d{4}$/.test(value)))];
        for (const value of years) {
          if (!Array.from(year.options).some(option => option.value === value)) year.add(new Option(value, value));
        }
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
  const currency = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
  const usd = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "USD", currencyDisplay: "code" });
  let revision = 0;
  const addReviewYears = (rows: { period: string }[]) => {
    const years = new Set(rows.map(row => row.period.match(/\b\d{4}\b/)?.[0]).filter(Boolean));
    for (const value of [...years].sort().reverse()) {
      if (value && !Array.from(year.options).some(option => option.value === value)) year.add(new Option(value, value));
    }
  };
  const loadReview = async (selectedYear: string, selectedMonth: string) => {
    const current = ++revision;
    list.hidden = historical.hidden = historicalCharts.hidden = positionCharts.hidden = true;
    status.textContent = "Carregando candidatos em revisão…";
    historicalStatus.textContent = "Carregando relatórios históricos…";
    await Promise.all([
    (async () => {
      if (!company) {
        status.textContent = "Selecione uma unidade para consultar candidatos por período.";
        return;
      }
      try {
        const rows = await getAutomationCandidates(company, selectedYear, selectedMonth);
        if (current !== revision) return;
        if (!rows?.length) {
          status.textContent = rows === null ? "A consulta de candidatos está indisponível." : "Sem candidatos disponíveis para o período.";
          return;
        }
        addReviewYears(rows);
        positionCharts.replaceChildren();
        for (const [kind, label] of Object.entries(periodKinds)) {
          for (const [code, formatter] of [["BRL", currency], ["USD", usd]] as const) {
            const series = rows.filter(row => row.periodKind === kind && row.currency === code);
            if (!series.length) continue;
            const group = document.createElement("div");
            const heading = document.createElement("h4");
            heading.textContent = `${label} · ${code}`;
            const charts = document.createElement("div");
            charts.className = "historical-review-charts";
            const reports = new Map<string, { period: string; facts: typeof series }>();
            for (const row of series) {
              const report = reports.get(row.documentId);
              if (report) report.facts.push(row);
              else reports.set(row.documentId, { period: row.period, facts: [row] });
            }
            renderHistoricalCharts(charts, [...reports.values()], formatter);
            group.append(heading, charts);
            positionCharts.append(group);
          }
        }
        positionCharts.hidden = !positionCharts.childElementCount;
        list.replaceChildren(...rows.map(row => {
          const li = document.createElement("li");
          const value = (row.currency === "USD" ? usd : currency).format(row.amount);
          const kind = periodKinds[row.periodKind] ?? "Período informado";
          li.textContent = `${labels[row.metric] ?? row.metric} · ${row.approximate ? "≈ " : ""}${value} · ${kind} ${row.period} · ${row.fileName}, linha ${row.line}`;
          return li;
        }));
        status.textContent = "Valores de origem documental, em revisão e separados dos totais oficiais.";
        list.hidden = false;
      } catch {
        if (current === revision) status.textContent = "Não foi possível carregar os candidatos em revisão.";
      }
    })(),
    (async () => {
      if (!company) {
        historicalStatus.textContent = "Selecione uma unidade para consultar o histórico.";
        return;
      }
      try {
        const reports = await getHistoricalReview(company, selectedYear, selectedMonth);
        if (current !== revision) return;
        addReviewYears(reports);
        if (reports.length === 0) {
          historicalStatus.textContent = "Sem relatórios históricos disponíveis para esta sessão e unidade.";
          return;
        }
        renderHistoricalCharts(historicalCharts, reports, currency);
        historical.replaceChildren(...reports.map(report => {
          const entry = document.createElement("div");
          const title = document.createElement("h4");
          title.textContent = `${report.unit} · ${report.period}`;
          const origin = document.createElement("p");
          origin.textContent = report.fileName;
          const values = document.createElement("ul");
          for (const fact of report.facts) {
            const row = document.createElement("li");
            row.textContent = `${labels[fact.metric] ?? fact.metric} · ${currency.format(fact.amount)} · ${fact.source}`;
            values.append(row);
          }
          for (const pending of report.review) {
            const row = document.createElement("li");
            row.textContent = `${labels[pending.metric] ?? pending.metric} · pendente · ${reviewReasons[pending.reason] ?? "Conferência necessária"}`;
            values.append(row);
          }
          entry.append(title, origin, values);
          return entry;
        }));
        historicalStatus.textContent = "Candidatos históricos aguardando revisão financeira.";
        historical.hidden = false;
      } catch {
        if (current === revision) historicalStatus.textContent = "Não foi possível carregar os relatórios históricos.";
      }
    })(),
    ]);
  };
  if (company) {
    filters.hidden = false;
    filters.addEventListener("change", () => { void loadReview(year.value, month.value); });
  }
  await Promise.all([coverageRequest, loadReview("", "")]);
}
