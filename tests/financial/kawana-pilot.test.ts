import assert from "node:assert/strict";
import test from "node:test";
import { createClient } from "@supabase/supabase-js";
import { getKawanaPilotData } from "../../src/services/financial/kawana-pilot";

function client(payload: unknown, status = 200) {
  const requests: { url: string; method?: string; body: unknown }[] = [];
  const supabase = createClient("https://pilot.example", "test-key", {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: async (input, init) => {
      requests.push({ url: String(input), method: init?.method, body: JSON.parse(String(init?.body)) });
      return Response.json(payload, { status });
    } },
  });
  return { supabase, requests };
}

const june = {
  period_year: 2025, period_month: 6, currency: "BRL",
  revenue: "4030.50", expense: 91053.42, net_result: "-87022.92",
  source_count: 1, data_status: "complete",
  categories: Array.from({ length: 9 }, (_, index) => ({ category: `Categoria ${index + 1}`, amount: index + 1 })),
};
const july = {
  ...june, period_month: 7, revenue: 7344.62, expense: "74901.78",
  net_result: -67557.16, source_count: 2, categories: [],
};
const august = {
  ...july, period_month: 8, revenue: "3902.16", expense: 48391.04, net_result: "-44488.88",
};

test("POST da RPC limita o recorte e conserva totais, BRL, revisão e fontes", async () => {
  const { supabase, requests } = client([august, july, { ...june, period_month: 9 }, june, { ...june, currency: "USD" }]);
  const rows = await getKawanaPilotData(supabase);
  assert.deepEqual(requests, [{
    url: "https://pilot.example/rest/v1/rpc/dashboard_kawana_pilot_data", method: "POST",
    body: { p_year: 2025, p_month_from: 6, p_month_to: 8 },
  }]);
  assert.deepEqual(rows.map(row => [
    row.month, row.revenue, row.expense, row.result, row.currency, row.status, row.sources, row.categories.length,
  ]), [
    [6, 4030.5, 91053.42, -87022.92, "BRL", "Em revisão", 1, 9],
    [7, 7344.62, 74901.78, -67557.16, "BRL", "Em revisão", 2, 0],
    [8, 3902.16, 48391.04, -44488.88, "BRL", "Em revisão", 2, 0],
  ]);
});

test("omite agosto quando a RPC retorna apenas a linha vazia da competência", async () => {
  const { supabase } = client([june, july, {
    ...august, revenue: null, expense: null, net_result: null, source_count: 0, data_status: "partial",
  }]);
  assert.deepEqual((await getKawanaPilotData(supabase)).map(row => row.month), [6, 7]);
});

test("preserva zero documentado e mantém lacunas e categorias ausentes", async () => {
  const { supabase } = client([
    { ...june, source_count: 0, revenue: null, expense: null, net_result: null, categories: [] },
    { ...july, revenue: 0, expense: null, net_result: "", data_status: "partial",
      categories: [{ category: "", amount: 1 }, { category: "Sem valor", amount: null }] },
  ]);
  assert.deepEqual(await getKawanaPilotData(supabase), [{
    month: 7, revenue: 0, expense: null, result: null,
    currency: "BRL", sources: 2, status: "Em revisão · parcial", categories: [],
  }]);
});

test("retorna vazio na sessão sem registros e falha em duplicatas ou erro RPC", async () => {
  assert.deepEqual(await getKawanaPilotData(client([]).supabase), []);
  await assert.rejects(getKawanaPilotData(client([june, june]).supabase), /duplicada/);
  await assert.rejects(getKawanaPilotData(client({ message: "Forbidden", code: "42501" }, 403).supabase), /indisponível/);
});
