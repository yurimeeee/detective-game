import { expect, type Page } from "@playwright/test";
import { getApps, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";

/** 테스트에서 에뮬레이터 데이터를 직접 조작한다(상태 전환·질문 기록 주입). */
export function adminDb() {
  const app =
    getApps().find((a) => a.name === "e2e-admin") ??
    initializeApp({ projectId: "demo-migung" }, "e2e-admin");
  return getFirestore(app);
}

export const PLAY_URL = /\/play\/([A-Za-z0-9_-]+)$/;

/** 상세에서 사건을 시작하고 세션 ID를 돌려준다(익명 로그인 포함). */
export async function startCase(page: Page, caseId = "e2e-alpha"): Promise<string> {
  await page.goto(`/cases/${caseId}`);
  await page.getByRole("button", { name: /사건 시작하기|이어하기/ }).click();
  await expect(page).toHaveURL(PLAY_URL);
  await expect(page.getByRole("log", { name: "질문 기록" })).toBeVisible();
  return PLAY_URL.exec(page.url())![1];
}

export async function addQuestions(sessionId: string, count: number) {
  const db = adminDb();
  const batch = db.batch();
  for (let i = 1; i <= count; i++) {
    batch.set(db.doc(`gameSessions/${sessionId}/questions/q${String(i).padStart(2, "0")}`), {
      requestId: `req-question-${i}`,
      text: `기록된 질문 ${i}`,
      verdict: i % 2 ? "YES" : "NO",
      message: `기록된 답변 ${i}`,
      ...(i === 3 ? { clueId: "C1" } : {}),
      createdAt: new Date(Date.UTC(2026, 9, 30, 0, 0, i)),
    });
  }
  batch.update(db.doc(`gameSessions/${sessionId}`), { questionCount: count });
  await batch.commit();
}
