import supabase from "../../lib/supabase/browser";
import type { LocalReconciliationResponse } from "../../services/financial/mvp-reconciliation-local";

const sessionStatus = document.querySelector<HTMLElement>("#mvp-status")!;
const identityStatus = document.querySelector<HTMLElement>("#mvp-identity")!;
const resultStatus = document.querySelector<HTMLElement>("#mvp-result")!;
const month = document.querySelector<HTMLInputElement>("#mvp-month")!;
const button = document.querySelector<HTMLButtonElement>("#mvp-apply")!;
const form = document.querySelector<HTMLFormElement>("#mvp-reconciliation-form")!;
const delegation = document.querySelector<HTMLElement>("#mvp-delegation")!;
const delegate = document.querySelector<HTMLSelectElement>("#mvp-delegate")!;
const grant = document.querySelector<HTMLButtonElement>("#mvp-grant")!;
const revoke = document.querySelector<HTMLButtonElement>("#mvp-revoke")!;
const delegationResult = document.querySelector<HTMLElement>("#mvp-delegation-result")!;

let version = 0;
let ready = false;
let submitting = false;
let authTimer: ReturnType<typeof setTimeout>;

function invalidate() {
  ready = false;
  button.disabled = true;
  delegation.hidden = true;
  return ++version;
}

async function operation(action: "status" | "reconcile" | "grant" | "revoke", selected: number, delegateId?: string): Promise<LocalReconciliationResponse> {
  const { data, error } = await supabase.functions.invoke<LocalReconciliationResponse>("mvp-reconciliation-local", {
    body: { action, month: selected, delegateId },
  });
  if (!error && data) return data;
  if (error?.context instanceof Response) {
    const body = await error.context.json().catch(() => null);
    if (typeof body?.message === "string") return body;
  }
  return { message: "A reconciliação local está indisponível. Confira se o servidor do Hub está em modo de desenvolvimento." };
}

async function validate() {
  const current = invalidate();
  const selected = month.valueAsNumber;
  identityStatus.textContent = "";
  if (!Number.isInteger(selected) || selected < 1 || selected > 8) {
    sessionStatus.textContent = "Selecione uma competência de janeiro a agosto de 2026.";
    return;
  }
  sessionStatus.textContent = "Verificando a sessão…";
  const result = await operation("status", selected);
  if (current !== version) return;
  sessionStatus.textContent = result.message;
  const identity = result.identity;
  if (identity) {
    identityStatus.textContent = `${identity.account} · usuário …${identity.userIdSuffix} · proprietário …${identity.ownerIdSuffix} · papel: ${identity.role}`;
  }
  ready = result.authorized === true;
  button.disabled = submitting || !ready;
  const administrators = result.administrators ?? [];
  const previousDelegate = delegate.value;
  delegate.replaceChildren(...administrators.map(id => new Option(`Administrador …${id.slice(-8)}`, id)));
  if (administrators.includes(previousDelegate)) delegate.value = previousDelegate;
  delegation.hidden = administrators.length === 0;
  return ready ? selected : undefined;
}

function refresh() {
  void validate().catch(() => {
    invalidate();
    sessionStatus.textContent = "Falha de conexão ao validar a sessão local.";
  });
}

month.addEventListener("input", refresh);
window.addEventListener("pageshow", event => { if (event.persisted) refresh(); });
const { data: { subscription } } = supabase.auth.onAuthStateChange(() => {
  invalidate();
  clearTimeout(authTimer);
  authTimer = setTimeout(refresh, 0);
});

async function manageDelegation(action: "grant" | "revoke") {
  const delegateId = delegate.value;
  if (delegation.hidden || !delegateId) return;
  const verb = action === "grant" ? "Autorizar" : "Revogar";
  if (!window.confirm(`${verb} a reconciliação técnica 12A.3 da Kawana para o administrador …${delegateId.slice(-8)}?`)) return;
  grant.disabled = true;
  revoke.disabled = true;
  try {
    delegationResult.textContent = (await operation(action, month.valueAsNumber, delegateId)).message;
  } catch {
    delegationResult.textContent = "Não foi possível confirmar o estado da delegação.";
  } finally {
    grant.disabled = false;
    revoke.disabled = false;
  }
}

grant.onclick = () => void manageDelegation("grant");
revoke.onclick = () => void manageDelegation("revoke");
window.addEventListener("pagehide", event => {
  if (!event.persisted) {
    clearTimeout(authTimer);
    subscription.unsubscribe();
  }
});

form.addEventListener("submit", async event => {
  event.preventDefault();
  if (!ready || submitting) return;
  submitting = true;
  resultStatus.textContent = "";
  try {
    const selected = await validate();
    if (selected === undefined) return;
    resultStatus.textContent = (await operation("reconcile", selected)).message;
  } catch {
    resultStatus.textContent = "Falha de conexão. Confira o estado da competência antes de repetir.";
  } finally {
    submitting = false;
    button.disabled = !ready;
  }
});
