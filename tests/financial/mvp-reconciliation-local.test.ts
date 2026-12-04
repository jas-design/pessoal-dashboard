import assert from "node:assert/strict";
import test from "node:test";
import { reconciliationAccess, selectLocalReconciliationManifest } from "../../src/services/financial/mvp-reconciliation-local";

const company = { name: "Kawana", owner_id: "owner-fixture", is_active: true };

test("proprietário conferido pelo pacote e pelo cadastro é o único autorizado", () => {
  assert.equal(reconciliationAccess("member-fixture", company.owner_id, "admin", company), "different-user");
  assert.equal(reconciliationAccess("member-fixture", company.owner_id, "admin", company, true), "authorized");
  assert.equal(reconciliationAccess("member-fixture", company.owner_id, "viewer", company, true), "different-user");
  assert.equal(reconciliationAccess(company.owner_id, company.owner_id, "owner", company), "authorized");
  assert.equal(reconciliationAccess(company.owner_id, company.owner_id, "owner", { ...company, is_active: false }), "unconfirmed-company-owner");
  assert.equal(reconciliationAccess(company.owner_id, company.owner_id, "viewer", company), "unconfirmed-company-owner");
  assert.equal(reconciliationAccess(company.owner_id, company.owner_id, "owner", null), "unconfirmed-company-owner");
});

test("servidor seleciona o manifesto da competência e exige proprietário e origem inequívocos", () => {
  const january = { p_company_id: "company-fixture", p_month: "2026-01-01", p_rows: [{ amount: "1.00" }] };
  const manifest = (entries: unknown[]) => "\uFEFF" + JSON.stringify({ manifests: entries });
  const backup = (owners: string[]) => JSON.stringify({ facts: owners.map(owner_id => ({ owner_id, company_id: january.p_company_id })) });
  const selected = selectLocalReconciliationManifest(manifest([january]), backup([company.owner_id]), 1);
  assert.deepEqual(selected?.manifest, january);
  assert.equal(selected?.expectedOwner, company.owner_id);
  assert.equal(selectLocalReconciliationManifest(manifest([january, january]), backup([company.owner_id]), 1), null);
  assert.equal(selectLocalReconciliationManifest(manifest([january]), backup([company.owner_id, "another-owner"]), 1), null);
  assert.equal(selectLocalReconciliationManifest(manifest([january]), backup([company.owner_id]), 2), null);
});
