import { getCatalogPeriod, getDocumentsPage, getDocumentText, type getLabiaDres, type DocumentCatalogItem } from "../../services/documents/catalog";
import { displayPeriod, matchesPeriod, readLabiaDreContext } from "../../services/financial/period-selection";

type LabiaDres = Awaited<ReturnType<typeof getLabiaDres>>;

const pageSize = 4;
const formatCount = new Intl.NumberFormat("pt-BR");

function readableLines(text: string) {
  const lines: string[] = [];
  let previousOcrLine = "";
  for (let line of text.split(/\r?\n/)) {
    let ocrLine = "";
    if (line.trimStart().startsWith("{") || line.trimStart().startsWith("[")) {
      try {
        const record = JSON.parse(line);
        const value = Array.isArray(record) ? record.at(-1) : record?.value;
        line = typeof value === "string" || typeof value === "number" ? String(value) : "";
        const at = record?.at;
        if (at && Number.isInteger(at.page) && typeof at.block === "string" && typeof at.line === "string") {
          ocrLine = `${at.page}/${at.block}/${at.line}`;
        }
      } catch {
        continue;
      }
    }
    const clean = line.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();
    if (!clean) continue;
    if (ocrLine && ocrLine === previousOcrLine) lines[lines.length - 1] += ` ${clean}`;
    else lines.push(clean);
    previousOcrLine = ocrLine;
  }
  return lines;
}

function summarizeText(lines: string[]) {
  lines = lines.filter(line => !/^(?:scanned (?:with|by)|digitalizado (?:com|por))\b|^camscanner[.!]?$/i.test(line));
  const anchor = lines.findIndex(line => /patrim[oô]nio|resultado|rendimentos?|imposto|faturamento|receita|despesa|saldo|portfolio|account value|declara[cç][aã]o/i.test(line));
  const first = anchor >= 0 ? anchor : 0;
  const snippet = lines.slice(first, first + 4).join(" ");
  return snippet.length > 155 ? `${snippet.slice(0, 152).trimEnd()}…` : snippet;
}

async function createTextCard(item: DocumentCatalogItem, isLabia: boolean, canPreview: boolean, cachedPreview?: LabiaDres[number]["preview"]) {
  const article = document.createElement("article");
  const title = document.createElement("h4");
  title.textContent = item.file_name;
  const label = item.metadata?.automation_mvp as Record<string, unknown> | undefined;
  const category = typeof label?.category === "string" ? label.category : item.category ?? "Sem categoria";
  const key = getCatalogPeriod(item);
  const period = key ? displayPeriod(key) : "sem período cadastrado";
  const categoryAndPeriod = document.createElement("p");
  categoryAndPeriod.className = "dashboard-relevant-texts-meta";
  const source = item.provider === "onedrive" ? "OneDrive" : item.source;
  categoryAndPeriod.textContent = `${category} · Catálogo: ${period} · ${source}`;
  article.append(title, categoryAndPeriod);
  if (!canPreview) {
    const dre = isLabia && cachedPreview ? readLabiaDreContext(cachedPreview.text) : null;
    if (dre) {
      const context = document.createElement("p");
      context.textContent = dre.label ? `${dre.label}. Moeda pendente.` : "Período interno e moeda pendentes.";
      article.append(context);
    }
    return article;
  }

  const excerpt = document.createElement("p");
  article.append(excerpt);
  try {
    const preview = cachedPreview === undefined ? await getDocumentText(item) : cachedPreview;
    if (!preview) throw new Error("Prévia indisponível.");
    const lines = readableLines(preview.text);
    excerpt.textContent = summarizeText(lines) || "Trecho indisponível.";
    const dre = isLabia ? readLabiaDreContext(lines.join("\n")) : null;
    if (dre) {
      const context = document.createElement("p");
      context.textContent = dre.label ? `${dre.label}. Moeda de apresentação pendente de confirmação.`
        : "Período interno e moeda de apresentação pendentes de confirmação.";
      excerpt.before(context);
    }
    if (lines.length) {
      const details = document.createElement("details");
      const summary = document.createElement("summary");
      summary.textContent = "Abrir prévia";
      summary.setAttribute("aria-label", `Abrir prévia de ${item.file_name}`);
      const content = document.createElement("pre");
      content.textContent = lines.join("\n");
      details.append(summary, content);
      if (preview.truncated) {
        const note = document.createElement("p");
        note.textContent = "Prévia limitada aos primeiros 4.000 caracteres.";
        details.append(note);
      }
      article.append(details);
    }
  } catch {
    excerpt.textContent = "Não foi possível consultar a prévia deste documento.";
  }
  return article;
}

export async function loadDashboardTexts(companyId: string, selection: string, isLabia: boolean, dres: LabiaDres | null, canPreview: boolean) {
  const panel = document.querySelector<HTMLElement>("[data-dashboard-texts]");
  const dre = panel?.querySelector<HTMLInputElement>("[data-dashboard-texts-dre]");
  const dreFilter = panel?.querySelector<HTMLElement>("[data-dashboard-texts-dre-filter]");
  const status = panel?.querySelector<HTMLElement>("[data-dashboard-texts-status]");
  const items = panel?.querySelector<HTMLElement>("[data-dashboard-texts-items]");
  const pagination = panel?.querySelector<HTMLElement>("[data-dashboard-texts-pagination]");
  const previous = panel?.querySelector<HTMLButtonElement>("[data-dashboard-texts-previous]");
  const next = panel?.querySelector<HTMLButtonElement>("[data-dashboard-texts-next]");
  if (!dre || !dreFilter || !status || !items || !pagination || !previous || !next) return;

  const [year, month, day] = selection === "all" ? [] : selection.split("-");
  // Catalog metadata has month precision. A position date never re-dates a document.
  const documentSelection = day ? `${year}-${month}` : selection;
  let page = 1;
  let revision = 0;
  dreFilter.hidden = !isLabia;
  dre.checked = isLabia;

  const loadPage = async () => {
    const current = ++revision;
    items.replaceChildren();
    pagination.hidden = true;
    status.textContent = "Carregando textos prioritários…";
    try {
      let documents: Array<{ item: DocumentCatalogItem; preview?: LabiaDres[number]["preview"] }>;
      let total: number;
      if (dre.checked) {
        if (!dres) throw new Error("DREs indisponíveis.");
        const matching = dres.filter(({ item, context }) =>
          matchesPeriod(context?.key || getCatalogPeriod(item), documentSelection));
        total = matching.length;
        documents = matching.slice((page - 1) * pageSize, page * pageSize);
      } else {
        const results = await getDocumentsPage({
          companyId, year, month: month ? String(Number(month)) : undefined, page, pageSize, source: "onedrive", priorityTextsOnly: true,
        });
        total = results.total;
        documents = results.items.map(item => ({ item }));
      }
      if (current !== revision) return;
      const cards = await Promise.all(documents.map(({ item, preview }) => createTextCard(item, isLabia, canPreview, preview)));
      if (current !== revision) return;
      items.replaceChildren(...cards);
      if (!cards.length) {
        status.textContent = dre.checked ? "Sem DREs com texto no período selecionado."
          : "Sem documentos P1 ou P2 com texto para esta unidade e período.";
        return;
      }
      const pages = Math.ceil(total / pageSize);
      const count = `${formatCount.format(total)} documentos com texto · Página ${page} de ${pages}`;
      status.textContent = day ? `${count}. Recorte documental de ${displayPeriod(documentSelection)}.` : count;
      previous.disabled = page <= 1;
      next.disabled = page >= pages;
      pagination.hidden = pages < 2;
    } catch {
      if (current === revision) status.textContent = "Não foi possível consultar os documentos prioritários.";
    }
  };

  dre.addEventListener("change", () => {
    page = 1;
    void loadPage();
  });
  previous.addEventListener("click", () => { page -= 1; void loadPage(); });
  next.addEventListener("click", () => { page += 1; void loadPage(); });
  await loadPage();
}
