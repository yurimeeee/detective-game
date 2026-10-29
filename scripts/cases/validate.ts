// 사용법: pnpm cases:validate [파일...]   (인자가 없으면 content/cases/*.json 전체)
import { validateCaseBundle } from "@/server/content/validate-case";

import { loadBundles } from "./load";

const bundles = loadBundles(process.argv.slice(2));
let failed = false;

for (const bundle of bundles) {
  const report = validateCaseBundle(bundle.file, bundle.regression, {
    expectedId: bundle.expectedId,
  });
  const verdict =
    report.errors.length > 0 ? "FAIL" : report.seedable ? "SEEDABLE" : "OK (not seedable)";
  console.log(`\n${bundle.path} — ${report.caseId} [${report.status}] ${verdict}`);
  for (const e of report.errors) console.log(`  ✗ ${e}`);
  for (const w of report.warnings) console.log(`  ! ${w}`);
  if (report.errors.length > 0) failed = true;
}

console.log(`\n${bundles.length} case file(s) checked.`);
process.exit(failed ? 1 : 0);
