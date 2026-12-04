import type { APIRoute } from "astro";
import { createClient } from "@supabase/supabase-js";
import { readFile } from "node:fs/promises";
import { publicEnv } from "../../lib/env/public";
import { reconciliationAccess, selectLocalReconciliationManifest } from "./mvp-reconciliation-local";

export const prerender = false;
const directory = "n8n/backups/2026-11-26-pilot";
const response = (status: number, body: Record<string, unknown>) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

export const POST: APIRoute = async ({ request }) => {
  const url = new URL(request.url);
  if (!import.meta.env.DEV || !["127.0.0.1", "localhost", "[::1]"].includes(url.hostname) ||
      request.headers.get("Origin") !== url.origin) {
    return response(404, { message: "Operação disponível somente no Hub local." });
  }
  const authorization = request.headers.get("Authorization");
  if (!authorization?.startsWith("Bearer ") || authorization === `Bearer ${publicEnv.supabaseAnonKey}`) {
    return response(401, { message: "Sem sessão do Supabase. Entre no Hub neste mesmo endereço." });
  }

  try {
    const input = await request.json();
    if (!["status", "reconcile", "grant", "revoke"].includes(input?.action) ||
        !Number.isInteger(input.month) || input.month < 1 || input.month > 8) {
      return response(400, { message: "Operação ou competência inválida." });
    }
    const client = createClient(publicEnv.supabaseUrl, publicEnv.supabaseAnonKey, {
      global: { headers: { Authorization: authorization } },
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
    const { data, error } = await client.auth.getUser();
    if (error || !data.user) {
      return response(401, { message: `O Supabase não confirmou a sessão (${error?.code ?? error?.status ?? "sem usuário"}).` });
    }
    const [manifestSource, backupSource] = await Promise.all([
      readFile(`${directory}/kawana-12a3-manifests.local.json`, "utf8"),
      readFile(`${directory}/mvp-day2-finance-production-before.local.json`, "utf8"),
    ]);
    const selected = selectLocalReconciliationManifest(manifestSource, backupSource, input.month);
    if (!selected) {
      return response(409, { message: "O manifesto privado ou a referência de propriedade não está disponível para esta competência." });
    }
    const { companyId, expectedOwner, period, manifest } = selected;

    const [role, company, canReconcile] = await Promise.all([
      client.rpc("company_access_role", { p_company_id: companyId }),
      client.from("companies").select("name, owner_id, is_active").eq("id", companyId).maybeSingle(),
      client.rpc("finance_can_reconcile_kawana_12a3", { p_company_id: companyId }),
    ]);
    const idMatches = data.user.id === expectedOwner;
    const safeRole = ["owner", "admin", "reviewer", "viewer"].includes(role.data) ? role.data : "sem vínculo";
    const email = data.user.email?.replace(/^(.).*(@.+)$/, "$1***$2") ?? "sem e-mail";
    const identity = { account: email, userIdSuffix: data.user.id.slice(-8), ownerIdSuffix: expectedOwner.slice(-8), role: safeRole, idMatches };
    if (role.error || company.error) {
      return response(409, { message: "A sessão foi validada, mas a consulta de permissões falhou.", identity });
    }
    const access = reconciliationAccess(data.user.id, expectedOwner, safeRole, company.data,
      !canReconcile.error && canReconcile.data === true);
    if (access === "different-user") {
      return response(403, { message: "A conta autenticada precisa ser a proprietária ou ter delegação 12A.3 ativa nesta unidade.", identity });
    }
    if (access !== "authorized") {
      return response(403, { message: "O cadastro atual da Kawana não confirma a propriedade ativa do pacote.", identity });
    }
    if (input.action === "status") {
      const members = idMatches && !canReconcile.error
        ? await client.from("company_members").select("user_id").eq("company_id", companyId).eq("role", "admin")
        : null;
      return response(200, { authorized: true, identity,
        administrators: members?.data?.map(member => member.user_id),
        message: `${idMatches ? "Proprietário confirmado." : "Administração com delegação 12A.3 confirmada."} Manifesto ${period.slice(0, 7)} carregado no servidor.` });
    }
    if (input.action === "grant" || input.action === "revoke") {
      if (!idMatches || safeRole !== "owner" || typeof input.delegateId !== "string" ||
          !/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(input.delegateId)) {
        return response(403, { message: "A gestão da delegação exige o proprietário e o administrador da unidade.", identity });
      }
      const { error: managementError } = await client.rpc("finance_manage_kawana_12a3_delegate", {
        p_company_id: companyId, p_delegate_id: input.delegateId, p_grant: input.action === "grant",
      });
      if (managementError) return response(409, { message: `Delegação recusada. ${managementError.message}`, identity });
      return response(200, { message: input.action === "grant" ? "Delegação técnica registrada." : "Delegação técnica revogada.", identity });
    }

    const { data: result, error: failure } = await client.rpc("finance_supersede_kawana_12a3", manifest);
    if (failure) return response(409, { message: `A RPC recusou a competência (${failure.code}). ${failure.message}`, identity });
    return response(200, {
      authorized: true, identity,
      message: `${period.slice(0, 7)} · ${Object.keys(result?.fact_ids ?? {}).length} fatos · ${result?.inserted ?? 0} inserções`,
    });
  } catch {
    return response(503, { message: "O servidor local não conseguiu ler o pacote privado ou consultar o Supabase." });
  }
};
