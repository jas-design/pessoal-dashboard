export type ReconciliationManifest = {
  p_company_id: string;
  p_month: string;
  [key: string]: unknown;
};

export type ReconciliationIdentity = {
  account: string;
  userIdSuffix: string;
  ownerIdSuffix: string;
  role: string;
  idMatches: boolean;
};

export type LocalReconciliationResponse = {
  message: string;
  authorized?: boolean;
  identity?: ReconciliationIdentity;
  administrators?: string[];
};

export function selectLocalReconciliationManifest(manifestSource: string, backupSource: string, month: number) {
  if (!Number.isInteger(month) || month < 1 || month > 8) return null;
  const { manifests } = JSON.parse(manifestSource.replace(/^\uFEFF/, "")) as { manifests: ReconciliationManifest[] };
  const { facts } = JSON.parse(backupSource.replace(/^\uFEFF/, "")) as { facts: { company_id: string; owner_id: string }[] };
  const companyId = manifests[0]?.p_company_id;
  const owners = new Set(facts.filter(fact => fact.company_id === companyId).map(fact => fact.owner_id));
  const [expectedOwner] = owners;
  const period = "2026-" + String(month).padStart(2, "0") + "-01";
  const matches = manifests.filter(manifest => manifest.p_month === period && manifest.p_company_id === companyId);
  if (!companyId || !expectedOwner || owners.size !== 1 || matches.length !== 1) return null;
  return { companyId, expectedOwner, period, manifest: matches[0]! };
}

export function reconciliationAccess(userId: string, expectedOwner: string, role: string, company: {
  owner_id: string; is_active: boolean; name: string;
} | null, delegated = false) {
  if (userId !== expectedOwner && (role !== "admin" || !delegated)) return "different-user";
  if (company?.owner_id !== expectedOwner || company?.name !== "Kawana" || !company?.is_active ||
      (userId === expectedOwner && role !== "owner")) {
    return "unconfirmed-company-owner";
  }
  return "authorized";
}
