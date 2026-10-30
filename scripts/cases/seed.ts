// 사용법: pnpm cases:seed   — APPROVED 사건만 Firestore에 멱등 업로드한다. 기본 대상은 에뮬레이터.
// 실제 프로젝트: pnpm cases:seed --confirm-project=<프로젝트 ID> (사용자 승인 후에만 실행, docs/RELEASE.md)
import { seedCases } from "@/server/content/seed-cases";
import { getAdminDb } from "@/server/firebase-admin";

import { loadBundles } from "./load";
import { resolveSeedTarget } from "./seed-target";

const target = resolveSeedTarget(process.env, process.argv.slice(2));
if ("error" in target) {
  console.error(`[cases:seed] ${target.error}`);
  console.error(
    "  에뮬레이터 예) pnpm emulators 실행 후  FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 FIREBASE_PROJECT_ID=demo-migung pnpm cases:seed",
  );
  process.exit(1);
}
process.env.FIREBASE_PROJECT_ID = target.projectId;
console.log(`[cases:seed] 대상: ${target.kind} ${target.projectId}`);

async function main() {
  const outcomes = await seedCases(
    getAdminDb(),
    loadBundles().map((b) => ({
      file: b.file,
      regression: b.regression,
      expectedId: b.expectedId,
    })),
  );
  for (const o of outcomes)
    console.log(`${o.action.padEnd(11)} ${o.caseId}${o.detail ? ` — ${o.detail}` : ""}`);
  process.exit(outcomes.some((o) => o.action === "blocked") ? 1 : 0);
}

main().catch((error: unknown) => {
  console.error("[cases:seed] 실패:", error instanceof Error ? error.message : error);
  process.exit(1);
});
