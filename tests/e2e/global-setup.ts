import { deleteApp, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";

import { e2eDocuments } from "./seed-data";

const PROJECT_ID = "demo-migung";

/** 에뮬레이터 Firestore를 비우고 E2E 사건을 넣는다. 에뮬레이터가 아니면 실행하지 않는다. */
export default async function globalSetup() {
  const host = process.env.FIRESTORE_EMULATOR_HOST;
  if (!host) throw new Error("FIRESTORE_EMULATOR_HOST is not set — run via `pnpm test:e2e`");

  const res = await fetch(
    `http://${host}/emulator/v1/projects/${PROJECT_ID}/databases/(default)/documents`,
    { method: "DELETE" },
  );
  if (!res.ok) throw new Error(`clear Firestore failed: ${res.status}`);

  const app = initializeApp({ projectId: PROJECT_ID }, "e2e-seed");
  try {
    const db = getFirestore(app);
    const batch = db.batch();
    for (const { path, data } of e2eDocuments()) batch.set(db.doc(path), data);
    await batch.commit();
  } finally {
    await deleteApp(app);
  }
}
