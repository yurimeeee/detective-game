import { expect, test } from "@playwright/test";

import { PLAY_URL, addQuestions, adminDb, startCase } from "./helpers";
import { E2E_CASES, E2E_SECRET_MARKER } from "./seed-data";

const [ALPHA] = E2E_CASES;

test.describe("game session", () => {
  test("start → reload restores → detail offers resume to the same session @mobile", async ({
    page,
  }) => {
    const sessionId = await startCase(page);
    await expect(page.getByRole("complementary", { name: "사건 정보" })).toContainText(ALPHA.title);

    await page.reload();
    await expect(page.getByRole("log", { name: "질문 기록" })).toBeVisible();
    await expect(page.getByRole("complementary", { name: "사건 정보" })).toContainText(ALPHA.title);

    await page.goto(`/cases/${ALPHA.id}`);
    const resume = page.getByRole("button", { name: "이어하기" });
    await expect(resume).toBeVisible();
    await expect(page.getByText("진행 중 · 질문 0/35")).toBeVisible();
    await resume.click();
    await expect(page).toHaveURL(new RegExp(`/play/${sessionId}$`));
  });

  test("another browser cannot open the session", async ({ page, browser }) => {
    const sessionId = await startCase(page);

    const stranger = await browser.newContext();
    const strangerPage = await stranger.newPage();
    await strangerPage.goto(`/play/${sessionId}`);
    await expect(strangerPage.locator("#main").getByText("세션을 찾을 수 없습니다")).toBeVisible();

    // 다른 익명 사용자로 로그인한 뒤에도 같은 404
    await startCase(strangerPage, E2E_CASES[1].id);
    await strangerPage.goto(`/play/${sessionId}`);
    await expect(strangerPage.locator("#main").getByText("세션을 찾을 수 없습니다")).toBeVisible();
    await stranger.close();
  });

  test("a malformed session id is a 404 page", async ({ page }) => {
    await page.goto("/play/..%2Fusers");
    await expect(page.getByText("페이지를 찾을 수 없습니다")).toBeVisible();
  });

  test("history loads newest first and pages back without losing position", async ({ page }) => {
    const sessionId = await startCase(page);
    await addQuestions(sessionId, 30);
    await page.reload();

    const log = page.getByRole("log", { name: "질문 기록" });
    await expect(log.getByText("기록된 답변 30", { exact: true })).toBeInViewport();
    await expect(log.getByText("기록된 답변 10", { exact: true })).toHaveCount(0);
    await expect(log.getByText("핵심 단서")).toHaveCount(0); // 3번은 아직 안 불러옴

    await log.getByRole("button", { name: "이전 질문 더 보기" }).click();
    await expect(log.getByText("기록된 답변 1", { exact: true })).toBeAttached();
    await expect(log.getByText("핵심 단서")).toHaveCount(1);
    await expect(log.getByRole("button", { name: "이전 질문 더 보기" })).toHaveCount(0);
    // 앞에 붙인 뒤에도 보던 위치(11번 근처)를 유지한다.
    await expect(log.getByText("기록된 답변 11", { exact: true })).toBeInViewport();
  });

  test("a question is judged, counted and survives reload @mobile", async ({ page }) => {
    await startCase(page);
    const log = page.getByRole("log", { name: "질문 기록" });
    const input = page.getByRole("textbox", { name: "질문 입력" });

    // 시드 사건의 질문 예제와 같은 표현 → mock 판정 YES + 핵심 단서
    await expect(async () => {
      await input.fill("질문?");
      await input.press("Enter");
      await expect(log.getByText("네, 질문하신 내용은 사실입니다.")).toBeVisible({ timeout: 1000 });
    }).toPass();
    await expect(log.getByText("핵심 단서")).toHaveCount(1);
    await expect(input).toHaveValue("");
    await expect(page.getByText("1/35")).toBeVisible();

    await input.fill("예제에 없는 질문인가요?");
    await input.press("Enter");
    await expect(log.getByText("확정된 사실만으로는 알 수 없습니다.")).toBeVisible();
    await expect(page.getByText("2/35")).toBeVisible();

    await page.reload();
    await expect(log.getByText("예제에 없는 질문인가요?")).toBeVisible();
    await expect(page.getByText("2/35")).toBeVisible();
  });

  test("a failed judgment keeps the text and retries with the same requestId", async ({ page }) => {
    await startCase(page);
    const input = page.getByRole("textbox", { name: "질문 입력" });
    const bodies: { requestId: string }[] = [];
    let failNext = true;
    await page.route("**/api/sessions/*/questions", async (route) => {
      if (route.request().method() !== "POST") return route.continue();
      bodies.push(route.request().postDataJSON());
      if (!failNext) return route.continue();
      failNext = false;
      await route.fulfill({
        status: 503,
        json: { code: "UNAVAILABLE", message: "판정을 완료하지 못했습니다.", requestId: "trace" },
      });
    });

    await expect(async () => {
      await input.fill("실패 후 재시도할 질문");
      await input.press("Enter");
      await expect(page.getByText("판정을 완료하지 못했습니다.")).toBeVisible({ timeout: 1000 });
    }).toPass();
    await expect(input).toHaveValue("실패 후 재시도할 질문");
    await expect(page.getByText("0/35")).toBeVisible();

    await input.press("Enter");
    await expect(
      page.getByRole("log", { name: "질문 기록" }).getByText("실패 후 재시도할 질문"),
    ).toBeVisible();
    await expect(page.getByText("1/35")).toBeVisible();
    expect(bodies).toHaveLength(2);
    expect(bodies[1].requestId).toBe(bodies[0].requestId);
  });

  test("the answer payload has no secret or clue id", async ({ page }) => {
    const sessionId = await startCase(page);
    const input = page.getByRole("textbox", { name: "질문 입력" });
    const response = page.waitForResponse(
      (r) =>
        r.url().endsWith(`/api/sessions/${sessionId}/questions`) && r.request().method() === "POST",
    );
    await expect(async () => {
      await input.fill("질문?");
      await input.press("Enter");
      await expect(page.getByText("1/35")).toBeVisible({ timeout: 1000 });
    }).toPass();
    const text = await (await response).text();
    expect(text).not.toContain(E2E_SECRET_MARKER);
    expect(text).not.toContain("clueId");
    expect(text).not.toContain('"C1"');
  });

  test("hints reveal one by one and survive reload", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const sessionId = await startCase(page);
    const aside = page.getByRole("complementary", { name: "사건 정보" });

    const revealed = aside.getByRole("list", { name: "공개한 힌트" }).getByRole("listitem");

    // 공개 전에는 어떤 응답에도 힌트 원문이 없다.
    const hintBodies: string[] = [];
    page.on("response", async (r) => {
      if (r.url().includes(`/api/sessions/${sessionId}/hints`)) hintBodies.push(await r.text());
    });

    await expect(aside.getByText("힌트 1", { exact: true })).toHaveCount(0);
    await expect(async () => {
      await aside.getByRole("button", { name: "힌트 1 공개" }).click({ timeout: 1000 });
      await expect(page.getByText("1/3")).toBeVisible({ timeout: 1000 });
    }).toPass();
    await expect(aside.getByRole("button", { name: "힌트 2 공개" })).toBeVisible();
    expect(hintBodies.join()).not.toContain("힌트 2");

    await page.reload();
    await expect(aside.getByRole("button", { name: "힌트 2 공개" })).toBeVisible();
    await expect(revealed).toHaveCount(1);
    await expect(revealed).toContainText("힌트 1");
    await expect(page.getByText("1/3")).toBeVisible();

    await aside.getByRole("button", { name: "힌트 2 공개" }).click();
    await aside.getByRole("button", { name: "힌트 3 공개" }).click();
    await expect(aside.getByText("힌트를 모두 공개했습니다.")).toBeVisible();
    await expect(revealed).toHaveCount(3);
    await expect(aside.getByRole("button", { name: /공개$/ })).toHaveCount(0);
  });

  test("the 10th question opens a hint for free", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const sessionId = await startCase(page);
    await adminDb().doc(`gameSessions/${sessionId}`).update({ questionCount: 9 });
    await page.reload();
    const aside = page.getByRole("complementary", { name: "사건 정보" });
    await expect(aside.getByText("키워드 1개").locator("visible=true")).toBeVisible();
    await expect(
      aside.getByText("질문 1개를 더 하면 무료로 열립니다.", { exact: false }),
    ).toBeVisible();

    await page.getByRole("textbox", { name: "질문 입력" }).fill("열 번째 질문인가요?");
    await page.keyboard.press("Enter");
    await expect(page.getByText("새 힌트가 열렸습니다.", { exact: false })).toBeVisible();
    await expect(aside.getByRole("list", { name: "공개한 힌트" })).toContainText("힌트 1");
  });

  test("a stale tab cannot burn an extra hint and catches up", async ({ page, context }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await startCase(page);
    const other = await context.newPage();
    await other.setViewportSize({ width: 1440, height: 900 });
    await other.goto(page.url());

    const staleButton = other.getByRole("button", { name: "힌트 1 공개" });
    await expect(staleButton).toBeVisible();
    await expect(async () => {
      await page.getByRole("button", { name: "힌트 1 공개" }).click({ timeout: 1000 });
      await expect(page.getByRole("button", { name: "힌트 2 공개" })).toBeVisible({
        timeout: 1000,
      });
    }).toPass();

    await staleButton.click();
    await expect(other.getByText("힌트 단계가 달라졌습니다.")).toBeVisible();
    await expect(other.getByRole("button", { name: "힌트 2 공개" })).toBeVisible();
    await expect(other.getByText("1/3")).toBeVisible();
  });

  test("a failed reveal retries with the same requestId", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await startCase(page);
    const bodies: { requestId: string; level: number }[] = [];
    let failNext = true;
    await page.route("**/api/sessions/*/hints", async (route) => {
      if (route.request().method() !== "POST") return route.continue();
      bodies.push(route.request().postDataJSON());
      if (!failNext) return route.continue();
      failNext = false;
      await route.fulfill({
        status: 503,
        json: { code: "UNAVAILABLE", message: "잠시 후 다시 시도해 주세요.", requestId: "trace" },
      });
    });
    const button = page.getByRole("button", { name: "힌트 1 공개" });
    await expect(async () => {
      await button.click({ timeout: 1000 });
      await expect(page.getByText("잠시 후 다시 시도해 주세요.")).toBeVisible({ timeout: 1000 });
    }).toPass();
    await expect(button).toBeVisible(); // 실패했으므로 단계가 그대로다.

    await button.click();
    await expect(page.getByText("1/3")).toBeVisible();
    expect(bodies.at(-1)!.requestId).toBe(bodies.at(-2)!.requestId);
  });

  test("the note saves automatically and is restored on reload", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await startCase(page);
    const note = page.getByRole("textbox", { name: "추리 노트 입력" });
    await expect(note).toBeEnabled();
    await note.fill("용의자는 둘이다\n둘째 줄");
    await expect(page.getByRole("status").filter({ hasText: "저장됨" })).toBeVisible();

    await page.reload();
    await expect(note).toHaveValue("용의자는 둘이다\n둘째 줄");
  });

  test("a note typed right before leaving is not lost", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await startCase(page);
    const note = page.getByRole("textbox", { name: "추리 노트 입력" });
    await expect(note).toBeEnabled();
    await note.fill("떠나기 직전 메모");
    await page.reload(); // 자동 저장 지연(800ms) 안에 떠난다.
    await expect(note).toHaveValue("떠나기 직전 메모");
  });

  test("mobile opens hints and notes in bottom sheets @mobile", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 780 });
    await startCase(page);

    await page.getByRole("button", { name: "힌트", exact: true }).click();
    const hintSheet = page.getByRole("dialog", { name: "힌트" });
    await expect(hintSheet).toBeVisible();
    await hintSheet.getByRole("button", { name: "힌트 1 공개" }).click();
    await expect(hintSheet.getByRole("listitem")).toContainText("힌트 1");
    await hintSheet.getByRole("button", { name: "닫기" }).click();
    await expect(hintSheet).toBeHidden();
    await expect(page.getByText("1/3")).toBeVisible();

    await page.getByRole("button", { name: "노트", exact: true }).click();
    const noteSheet = page.getByRole("dialog", { name: "추리 노트" });
    const note = noteSheet.getByRole("textbox", { name: "추리 노트 입력" });
    await note.fill("모바일 메모");
    await expect(noteSheet.getByText("저장됨")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(noteSheet).toBeHidden();

    await page.reload();
    await page.getByRole("button", { name: "노트", exact: true }).click();
    await expect(page.getByRole("textbox", { name: "추리 노트 입력" })).toHaveValue("모바일 메모");
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "힌트", exact: true }).click();
    await expect(page.getByRole("dialog", { name: "힌트" }).getByRole("listitem")).toContainText(
      "힌트 1",
    );
  });

  test("an ended session keeps revealed hints but cannot reveal more", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const sessionId = await startCase(page);
    await expect(async () => {
      await page.getByRole("button", { name: "힌트 1 공개" }).click({ timeout: 1000 });
      await expect(page.getByText("1/3")).toBeVisible({ timeout: 1000 });
    }).toPass();
    await adminDb().doc(`gameSessions/${sessionId}`).update({ status: "GAVE_UP" });
    await page.reload();
    const aside = page.getByRole("complementary", { name: "사건 정보" });
    await expect(aside.getByRole("list", { name: "공개한 힌트" })).toContainText("힌트 1");
    await expect(aside.getByRole("button", { name: /공개$/ })).toHaveCount(0);
  });

  test("an ended session shows result CTA and the case starts fresh", async ({ page }) => {
    const sessionId = await startCase(page);
    await adminDb().doc(`gameSessions/${sessionId}`).update({ status: "GAVE_UP" });
    await page.reload();

    await expect(page.getByText("포기한 사건입니다.")).toBeVisible();
    await expect(page.getByRole("link", { name: "결과 보기" })).toHaveAttribute(
      "href",
      `/result/${sessionId}`,
    );
    await expect(page.getByRole("textbox", { name: "질문 입력" })).toHaveCount(0);

    await page.goto(`/cases/${ALPHA.id}`);
    await page.getByRole("button", { name: "사건 시작하기" }).click();
    await expect(page).toHaveURL(PLAY_URL);
    expect(PLAY_URL.exec(page.url())![1]).not.toBe(sessionId);
  });
});
