import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { basename, dirname, resolve } from "node:path";

import {
  extractFinancialXlsx,
  XLSX_MIME_TYPE,
} from "../../src/services/financial/financial-xlsx-adapter";
import { reviewKawanaHistoricalWorkbook } from "../../src/services/financial/kawana-xlsx-parser";

function readArgument(name: string) {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

function requireArgument(name: string) {
  const value = readArgument(name);
  if (!value) throw new Error(`Argumento obrigatório ausente: ${name}`);
  return value;
}

const inputPath = resolve(requireArgument("--input"));
const companyName = requireArgument("--company-name");
const mappingId = requireArgument("--mapping");
const mappingVersion = requireArgument("--mapping-version");
const inputBaseName = basename(inputPath).replace(/\.xlsx$/i, "");
const outputPath = resolve(
  readArgument("--output") ?? `.local/financial-parser/${inputBaseName}-dry-run.json`,
);
const file = await readFile(inputPath);
const company = { id: readArgument("--company-id") ?? null, name: companyName };
const document = {
  id: readArgument("--document-id") ?? null,
  fileName: basename(inputPath),
  etag: readArgument("--etag") ?? createHash("sha256").update(file).digest("hex"),
};
const periodMonth = readArgument("--period");
if (process.argv.includes("--historical-review")) {
  if (mappingId !== "kawana-management-report" || mappingVersion !== "2" ||
      !/\.xlsx$/i.test(inputPath) || file.length > 25 * 1024 * 1024) {
    throw new Error("A revisão histórica exige um XLSX e o mapeamento Kawana v2.");
  }
  const review = await reviewKawanaHistoricalWorkbook(file, { company, document, expectedPeriod: periodMonth }, {
    allowItauInvestment2025: process.argv.includes("--kawana-itau-2025"),
  });
  await mkdir(dirname(outputPath), { recursive: true });
  await writeFile(outputPath, `${JSON.stringify(review, null, 2)}\n`, "utf8");
  console.log(JSON.stringify({ status: review.status, verified: review.verified.length, review: review.review.length }));
  process.exit(0);
}
const result = await extractFinancialXlsx({
  binary: file,
  mimeType: XLSX_MIME_TYPE,
  mapping: {
    id: mappingId,
    version: mappingVersion,
  },
  company,
  document,
  periodMonth,
}).catch(async (error: unknown) => {
  if (process.argv.includes("--diagnose") && error instanceof Error) {
    const detail = error.cause instanceof Error ? error.cause.message : error.message;
    // Keep cell references and parser errors in the requested private output.
    await mkdir(dirname(outputPath), { recursive: true });
    await writeFile(outputPath, JSON.stringify({ status: "rejected", code: error.name, detail }, null, 2), "utf8");
    console.error(JSON.stringify({ status: "rejected", code: error.name, detailSaved: true }));
    process.exit(1);
  }
  throw error;
});

await mkdir(dirname(outputPath), { recursive: true });
await writeFile(outputPath, `${JSON.stringify(result, null, 2)}\n`, "utf8");

console.log(JSON.stringify({
  status: result.status,
  publishable: result.publishable,
  sheets: result.metadata.sheetCount,
  facts: result.statistics.factCount,
  bankTransactions: result.statistics.bankTransactionCount,
  formulaErrors: result.statistics.formulaErrorCount,
  failedOrUnavailableReconciliations: result.reconciliations.filter(
    (item) => item.status !== "passed",
  ).length,
  output: outputPath,
}));
