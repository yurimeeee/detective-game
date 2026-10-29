// 사용법: pnpm cases:seed   — APPROVED 사건만 Firestore 에뮬레이터에 멱등 업로드한다.
// 실제 Firebase 프로젝트 대상 시드는 STEP 12에서 사용자 명시 승인 후 별도 활성화한다.
import { seedCases } from "@/server/content/seed-cases";
import { getAdminDb } from "@/server/firebase-admin";

import { loadBundles } from "./load";

if (!process.env.FIRESTORE_EMULATOR_HOST) {
  console.error(
    "[cases:seed] FIRESTORE_EMULATOR_HOST가 없습니다. 에뮬레이터 대상으로만 실행할 수 있습니다.\n" +
      "  예) pnpm emulators 실행 후  FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 FIREBASE_PROJECT_ID=demo-migung pnpm cases:seed",
  );
  process.exit(1);
}
process.env.FIREBASE_PROJECT_ID ??= "demo-migung";
if (!process.env.FIREBASE_PROJECT_ID.startsWith("demo-")) {
  console.error("[cases:seed] 에뮬레이터 시드는 demo- 프로젝트 ID만 허용합니다.");
  process.exit(1);
}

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
