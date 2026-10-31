import { expect, test, type Page } from "@playwright/test";

import { adminDb, PLAY_URL, startCase } from "./helpers";
import { E2E_CASES, E2E_SECRET_MARKER } from "./seed-data";

const RESULT_URL = /\/result\/([A-Za-z0-9_-]+)$/;

/** mock 채점기는 답안에 쓰인 기준 ID를 충족으로 본다. 시드 루브릭: R1 60(필수), R2 30, R3 10. */
async function submitAnswer(page: Page, answer: string) {
  const open = page.getByRole("button", { name: "추리 제출" });
  if (!(await page.getByRole("dialog").isVisible())) {
    await expect(async () => {
      await open.click({ timeout: 1000 });
      await expect(page.getByRole("dialog", { name: "최종 추리 제출" })).toBeVisible({
        timeout: 1000,
      });
    }).toPass();
  }
  const sheet = page.getByRole("dialog", { name: "최종 추리 제출" });
  await sheet.getByRole("textbox", { name: "최종 추리 입력" }).fill(answer);
  await sheet.getByRole("button", { name: "제출하기" }).click();
  return sheet;
}

test.describe("submit and result", () => {
  test("wrong then right: feedback, attempt count, solved result @mobile", async ({ page }) => {
    const sessionId = await startCase(page);
    const sheet = await submitAnswer(page, "R2 R3 를 추리했습니다");

    await expect(sheet.getByText("직전 제출 40점")).toBeVisible();
    await expect(sheet.getByText("핵심 요소가 빠져")).toBeVisible();
    await expect(sheet.getByRole("textbox", { name: "최종 추리 입력" })).toHaveValue("");
    await expect(sheet.getByText("(제출 1/3)")).toBeVisible();
    await expect(page.getByText(E2E_SECRET_MARKER)).toHaveCount(0);

    await submitAnswer(page, "R1 R2 가 진상입니다");
    await expect(page).toHaveURL(new RegExp(`/result/${sessionId}$`));
    await expect(page.getByRole("heading", { name: "사건 결과" })).toBeVisible();
    await expect(page.getByRole("status")).toHaveText("해결");
    await expect(page.getByText("90 / 100")).toBeVisible();
    await expect(page.getByText(E2E_SECRET_MARKER)).toBeVisible();

    await page.getByText("2번째 제출").click();
    const second = page.locator("details").filter({ hasText: "2번째 제출" });
    await expect(second.getByText("핵심 원인")).toBeVisible();
    await expect(second.getByText("R1 R2 가 진상입니다")).toBeVisible();

    await page.reload();
    await expect(page.getByText(E2E_SECRET_MARKER)).toBeVisible();
  });

  test("three wrong answers fail the case and reveal the solution", async ({ page }) => {
    await startCase(page);
    await submitAnswer(page, "모름 1");
    await expect(page.getByText("(제출 1/3)")).toBeVisible();
    await submitAnswer(page, "모름 2");
    await expect(page.getByText("(제출 2/3)")).toBeVisible();
    await submitAnswer(page, "모름 3");
    await expect(page).toHaveURL(RESULT_URL);
    await expect(page.getByRole("status")).toHaveText("제출 기회 소진");
    await expect(page.getByText(E2E_SECRET_MARKER)).toBeVisible();
  });

  test("a failed grade keeps the answer and retries with the same requestId", async ({ page }) => {
    await startCase(page);
    const bodies: { requestId: string }[] = [];
    let failNext = true;
    await page.route("**/api/sessions/*/submit", async (route) => {
      bodies.push(route.request().postDataJSON());
      if (!failNext) return route.continue();
      failNext = false;
      await route.fulfill({
        status: 503,
        json: { code: "UNAVAILABLE", message: "채점을 완료하지 못했습니다.", requestId: "trace" },
      });
    });
    const sheet = await submitAnswer(page, "R1 다시 보낼 답");
    await expect(page.getByText("채점을 완료하지 못했습니다.")).toBeVisible();
    await expect(sheet.getByRole("textbox", { name: "최종 추리 입력" })).toHaveValue(
      "R1 다시 보낼 답",
    );
    await expect(sheet.getByText("(제출 0/3)")).toBeVisible();

    await sheet.getByRole("button", { name: "제출하기" }).click();
    await expect(sheet.getByText("직전 제출 60점")).toBeVisible();
    expect(bodies).toHaveLength(2);
    expect(bodies[1].requestId).toBe(bodies[0].requestId);
  });

  test("an early hint lowers the final score but not the verdict", async ({ page }) => {
    const sessionId = await startCase(page);
    await adminDb().doc(`gameSessions/${sessionId}`).update({ hintLevel: 1, earlyHintCount: 1 });
    await page.reload();
    await submitAnswer(page, "R1 R2 가 진상입니다");

    await expect(page).toHaveURL(new RegExp(`/result/${sessionId}$`));
    await expect(page.getByRole("status")).toHaveText("해결");
    await expect(page.getByText("80 / 100")).toBeVisible();
    await expect(page.getByText("추리 90점에서", { exact: false })).toBeVisible();
    await page.goto("/history");
    await expect(page.getByText("최종 80점", { exact: false })).toBeVisible();
  });

  test("giving up asks first, then reveals; the case starts fresh @mobile", async ({ page }) => {
    const sessionId = await startCase(page);
    const button = page.getByRole("button", { name: "포기", exact: true });
    await expect(async () => {
      await button.click({ timeout: 1000 });
      await expect(page.getByRole("alertdialog")).toBeVisible({ timeout: 1000 });
    }).toPass();
    await page.getByRole("button", { name: "계속 풀기" }).click();
    await expect(page).toHaveURL(PLAY_URL);
    expect((await adminDb().doc(`gameSessions/${sessionId}`).get()).data()?.status).toBe(
      "IN_PROGRESS",
    );

    await button.click();
    await page.getByRole("button", { name: "포기하고 진상 보기" }).click();
    await expect(page).toHaveURL(new RegExp(`/result/${sessionId}$`));
    await expect(page.getByRole("status")).toHaveText("포기");
    await expect(page.getByText("제출 기록 없음")).toBeVisible();
    await expect(page.getByText(E2E_SECRET_MARKER)).toBeVisible();

    await page.goto(`/cases/${E2E_CASES[0].id}`);
    await page.getByRole("button", { name: "사건 시작하기" }).click();
    await expect(page).toHaveURL(PLAY_URL);
    expect(PLAY_URL.exec(page.url())![1]).not.toBe(sessionId);
  });

  test("the result of a session in progress is blocked with no secret in the page", async ({
    page,
  }) => {
    const sessionId = await startCase(page);
    const bodies: string[] = [];
    page.on("response", async (r) => {
      if (r.url().includes("/api/")) bodies.push(await r.text().catch(() => ""));
    });
    const response = await page.goto(`/result/${sessionId}`);
    expect(await response!.text()).not.toContain(E2E_SECRET_MARKER);
    await expect(page.getByText("아직 진행 중인 사건입니다")).toBeVisible();
    await expect(page.getByRole("link", { name: "사건으로 돌아가기" })).toHaveAttribute(
      "href",
      `/play/${sessionId}`,
    );
    expect(bodies.join()).not.toContain(E2E_SECRET_MARKER);
  });

  test("the result HTML has no solution even after the session ended", async ({ page }) => {
    const sessionId = await startCase(page);
    await adminDb().doc(`gameSessions/${sessionId}`).update({ status: "GAVE_UP" });
    const response = await page.goto(`/result/${sessionId}`);
    expect(await response!.text()).not.toContain(E2E_SECRET_MARKER);
    await expect(page.getByText(E2E_SECRET_MARKER)).toBeVisible();
  });

  test("another browser cannot see a finished result", async ({ page, browser }) => {
    const sessionId = await startCase(page);
    await adminDb().doc(`gameSessions/${sessionId}`).update({ status: "GAVE_UP" });

    const stranger = await browser.newContext();
    const strangerPage = await stranger.newPage();
    await strangerPage.goto(`/result/${sessionId}`);
    await expect(strangerPage.getByText("결과를 찾을 수 없습니다")).toBeVisible();

    await startCase(strangerPage, E2E_CASES[1].id);
    await strangerPage.goto(`/result/${sessionId}`);
    await expect(strangerPage.getByText("결과를 찾을 수 없습니다")).toBeVisible();
    await expect(strangerPage.getByText(E2E_SECRET_MARKER)).toHaveCount(0);
    await stranger.close();
  });

  test("a malformed result id is a 404 page", async ({ page }) => {
    await page.goto("/result/..%2Fusers");
    await expect(page.getByText("페이지를 찾을 수 없습니다")).toBeVisible();
  });

  test("a tab left open moves to the ended screen when the session ended elsewhere", async ({
    page,
  }) => {
    const sessionId = await startCase(page);
    const input = page.getByRole("textbox", { name: "질문 입력" });
    await expect(input).toBeEnabled();
    await adminDb().doc(`gameSessions/${sessionId}`).update({ status: "GAVE_UP" });
    await expect(async () => {
      await input.fill("끝난 뒤 질문");
      await input.press("Enter");
      await expect(page.getByText("포기한 사건입니다.")).toBeVisible({ timeout: 1000 });
    }).toPass();
    await expect(input).toHaveCount(0);
  });

  test("a note typed just before finishing is still saved", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const sessionId = await startCase(page);
    const note = page.getByRole("textbox", { name: "추리 노트 입력" });
    await expect(note).toBeEnabled();
    await note.fill("마지막 메모");
    await page.getByRole("button", { name: "포기", exact: true }).click();
    await page.getByRole("button", { name: "포기하고 진상 보기" }).click();
    await expect(page).toHaveURL(RESULT_URL);
    await expect
      .poll(async () => {
        const doc = await adminDb().doc(`gameSessions/${sessionId}/notes/main`).get();
        return doc.data()?.body;
      })
      .toBe("마지막 메모");
  });

  test("history lists records and links to play or result", async ({ page }) => {
    await page.goto("/history");
    await expect(page.getByText("아직 플레이 기록이 없습니다")).toBeVisible();

    const finished = await startCase(page, E2E_CASES[0].id);
    await adminDb().doc(`gameSessions/${finished}`).update({ status: "GAVE_UP" });
    const open = await startCase(page, E2E_CASES[2].id);

    await page.goto("/cases");
    await page.getByRole("link", { name: "내 기록" }).click();
    await expect(page).toHaveURL(/\/history$/);
    const finishedLink = page.getByRole("link", { name: new RegExp(E2E_CASES[0].title) });
    const openLink = page.getByRole("link", { name: new RegExp(E2E_CASES[2].title) });
    await expect(finishedLink).toHaveAttribute("href", `/result/${finished}`);
    await expect(finishedLink).toContainText("포기");
    await expect(openLink).toHaveAttribute("href", `/play/${open}`);
    await expect(openLink).toContainText("진행 중");
  });
});
