import { execFile } from "node:child_process";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

import { adminDb, startCase } from "./helpers";

const WCAG = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

async function expectNoAxeViolations(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(WCAG).analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.nodes.length}`)).toEqual([]);
}

async function openSheet(page: Page, name: string, dialog: string) {
  await expect(async () => {
    await page.getByRole("button", { name, exact: true }).click({ timeout: 1000 });
    await expect(page.getByRole("dialog", { name: dialog })).toBeVisible({ timeout: 1000 });
  }).toPass();
  return page.getByRole("dialog", { name: dialog });
}

test.describe("security headers", () => {
  for (const path of ["/", "/cases", "/api/cases"]) {
    test(`${path} forbids framing and sniffing`, async ({ request }) => {
      const headers = (await request.get(path)).headers();
      expect(headers["content-security-policy"]).toContain("frame-ancestors 'none'");
      expect(headers["x-frame-options"]).toBe("DENY");
      expect(headers["x-content-type-options"]).toBe("nosniff");
      expect(headers["referrer-policy"]).toBe("strict-origin-when-cross-origin");
      expect(headers["strict-transport-security"]).toContain("max-age=");
      expect(headers["x-powered-by"]).toBeUndefined();
    });
  }
});

test.describe("recovery from limits and outages", () => {
  test("a 429 on a question keeps the text, charges nothing, and retry works @mobile", async ({
    page,
  }) => {
    await startCase(page);
    const input = page.getByRole("textbox", { name: "질문 입력" });
    let limited = true;
    await page.route("**/api/sessions/*/questions", async (route) => {
      if (route.request().method() !== "POST" || !limited) return route.continue();
      limited = false;
      await route.fulfill({
        status: 429,
        headers: { "retry-after": "30" },
        json: {
          code: "RATE_LIMITED",
          message: "요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.",
          requestId: "trace",
        },
      });
    });

    await expect(async () => {
      await input.fill("제한에 걸린 질문");
      await input.press("Enter");
      await expect(page.getByText("요청이 너무 많습니다")).toBeVisible({ timeout: 1000 });
    }).toPass();
    await expect(input).toHaveValue("제한에 걸린 질문");
    await expect(page.getByText("0/35")).toBeVisible();

    await input.press("Enter");
    await expect(
      page.getByRole("log", { name: "질문 기록" }).getByText("제한에 걸린 질문"),
    ).toBeVisible();
    await expect(page.getByText("1/35")).toBeVisible();
  });

  test("the real budget limit reaches the player as a clear message", async ({ page }) => {
    const sessionId = await startCase(page);
    const session = await adminDb().doc(`gameSessions/${sessionId}`).get();
    // 사용자별 하루 한도를 채운다(rate-limit-repo의 문서 ID 규칙). 날짜가 바뀌어도 되도록 다음 날도 채운다.
    const DAY = 86_400_000;
    const today = Math.floor(Date.now() / DAY);
    for (const day of [today, today + 1]) {
      await adminDb()
        .doc(`rateLimits/${session.get("userId")}_ai-judge_${day}`)
        .set({ count: 300, expiresAt: new Date((day + 2) * DAY) });
    }

    const input = page.getByRole("textbox", { name: "질문 입력" });
    await expect(async () => {
      await input.fill("한도를 넘긴 질문");
      await input.press("Enter");
      await expect(page.getByText("오늘 사용할 수 있는 횟수를 모두 썼습니다")).toBeVisible({
        timeout: 1000,
      });
    }).toPass();
    await expect(input).toHaveValue("한도를 넘긴 질문");
    await expect(page.getByText("0/35")).toBeVisible();
  });

  test("a lost connection while submitting keeps the answer and the attempt", async ({ page }) => {
    await startCase(page);
    const sheet = await openSheet(page, "추리 제출", "최종 추리 제출");
    const answer = sheet.getByRole("textbox", { name: "최종 추리 입력" });
    await page.route("**/api/sessions/*/submit", (route) => route.abort("internetdisconnected"));
    await answer.fill("연결이 끊긴 답안");
    await sheet.getByRole("button", { name: "제출하기" }).click();
    await expect(page.getByText("네트워크 연결을 확인한 뒤 다시 시도해 주세요.")).toBeVisible();
    await expect(answer).toHaveValue("연결이 끊긴 답안");
    await expect(sheet.getByText("(제출 1/3)")).toHaveCount(0);
  });

  test("note autosave waits for a pause instead of saving on every round trip", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await startCase(page);
    const note = page.getByRole("textbox", { name: "추리 노트 입력" });
    await expect(note).toBeEnabled();
    let saves = 0;
    await page.route("**/api/sessions/*/notes", (route) => {
      if (route.request().method() === "PUT") saves++;
      return route.continue();
    });
    // 저장 지연(800ms)보다 짧은 간격으로 3초 넘게 입력한다.
    await note.pressSequentially("가".repeat(30), { delay: 100 });
    expect(saves).toBeLessThanOrEqual(1);
    await expect(page.getByText("저장됨")).toBeVisible();
    await page.reload();
    await expect(note).toHaveValue("가".repeat(30));
  });

  test("a rate-limited note save retries by itself after the wait", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await startCase(page);
    const note = page.getByRole("textbox", { name: "추리 노트 입력" });
    await expect(note).toBeEnabled();
    let limited = true;
    await page.route("**/api/sessions/*/notes", async (route) => {
      if (route.request().method() !== "PUT" || !limited) return route.continue();
      limited = false;
      await route.fulfill({
        status: 429,
        headers: { "retry-after": "1" },
        json: { code: "RATE_LIMITED", message: "요청이 너무 많습니다.", requestId: "trace" },
      });
    });
    await note.fill("한도에 걸린 메모");
    await expect(page.getByText("저장하지 못했습니다")).toBeVisible();
    await expect(page.getByText("저장됨")).toBeVisible();
    await page.reload();
    await expect(note).toHaveValue("한도에 걸린 메모");
  });

  test("a failed session load offers a retry that recovers", async ({ page }) => {
    const sessionId = await startCase(page);
    let fail = true;
    await page.route(`**/api/sessions/${sessionId}`, async (route) => {
      if (!fail) return route.continue();
      await route.fulfill({
        status: 500,
        json: { code: "INTERNAL", message: "일시적인 오류가 발생했습니다.", requestId: "trace" },
      });
    });
    await page.reload();
    const retry = page.getByRole("button", { name: "다시 시도" });
    await expect(retry).toBeVisible();
    fail = false;
    await retry.click();
    await expect(page.getByRole("log", { name: "질문 기록" })).toBeVisible();
  });
});

test.describe("accessibility of dialogs", () => {
  test.use({ viewport: { width: 360, height: 640 } });

  test("the submit sheet has no axe violations and traps focus", async ({ page }) => {
    await startCase(page);
    const sheet = await openSheet(page, "추리 제출", "최종 추리 제출");
    await expectNoAxeViolations(page);
    for (let i = 0; i < 6; i++) {
      await page.keyboard.press("Tab");
      // 포커스 가드를 잠깐 거친 뒤 시트 안으로 돌아온다.
      await expect
        .poll(() => sheet.evaluate((el) => el.contains(document.activeElement)))
        .toBe(true);
    }
    await page.keyboard.press("Escape");
    await expect(sheet).toBeHidden();
    await expect(page.getByRole("button", { name: "추리 제출" })).toBeFocused();
  });

  test("the give-up dialog has no axe violations and cancel returns focus", async ({ page }) => {
    await startCase(page);
    const trigger = page.getByRole("button", { name: "포기", exact: true });
    await expect(async () => {
      await trigger.click({ timeout: 1000 });
      await expect(page.getByRole("alertdialog")).toBeVisible({ timeout: 1000 });
    }).toPass();
    await expectNoAxeViolations(page);
    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: /취소|계속/ })
      .click();
    await expect(page.getByRole("alertdialog")).toBeHidden();
    await expect(trigger).toBeFocused();
  });
});

test.describe("beta feedback", () => {
  test("a player can send feedback while playing and from the result @mobile", async ({ page }) => {
    const sessionId = await startCase(page);
    // 모바일은 접힌 사건 패널 안에 있다.
    const expand = page.getByText("사건 보기");
    if (await expand.isVisible()) await expand.click();
    const open = page.getByRole("button", { name: "의견 보내기" }).locator("visible=true");
    await expect(async () => {
      await open.click({ timeout: 1000 });
      await expect(page.getByRole("dialog", { name: "의견 보내기" })).toBeVisible({
        timeout: 1000,
      });
    }).toPass();
    const sheet = page.getByRole("dialog", { name: "의견 보내기" });
    await expectNoAxeViolations(page);
    await expect(sheet.getByRole("button", { name: "보내기" })).toBeDisabled();
    await sheet.getByRole("radio", { name: "화면·오류" }).check();
    await sheet.getByRole("textbox", { name: "내용" }).fill("베타 의견입니다");
    await sheet.getByRole("button", { name: "보내기" }).click();
    await expect(page.getByText("보내 주셔서 감사합니다.")).toBeVisible();
    await expect(sheet).toBeHidden();

    await expect
      .poll(async () => {
        const docs = await adminDb()
          .collection("feedback")
          .where("sessionId", "==", sessionId)
          .get();
        return docs.docs.map((d) => [d.get("category"), d.get("message")]);
      })
      .toEqual([["BUG", "베타 의견입니다"]]);

    await adminDb().doc(`gameSessions/${sessionId}`).update({ status: "GAVE_UP" });
    await page.goto(`/result/${sessionId}`);
    await expect(page.getByRole("button", { name: "의견 보내기" })).toBeVisible();
  });
});

test.describe("deploy smoke script", () => {
  const smoke = (url: string, ...flags: string[]) =>
    new Promise<{ code: number; output: string }>((resolve) => {
      execFile("node", ["scripts/release/smoke.mjs", url, ...flags], (error, stdout) => {
        resolve({ code: error ? Number(error.code) : 0, output: stdout });
      });
    });

  test("passes against this production build", async ({ baseURL }) => {
    const { code, output } = await smoke(baseURL!);
    expect(output).toContain("결과: 통과");
    expect(code).toBe(0);
  });

  test("fails when too few cases are public", async ({ baseURL }) => {
    const { code, output } = await smoke(baseURL!, "--min-cases=999");
    expect(output).toContain("실패 공개 사건 999개 이상");
    expect(code).toBe(1);
  });

  test("fails against a server without the protections", async () => {
    const server = createServer((_req, res) => {
      res.writeHead(200, { "content-type": "application/json", "x-powered-by": "x" });
      res.end(JSON.stringify({ cases: [{ solution: "유출" }] }));
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const { port } = server.address() as AddressInfo;
    try {
      const { code, output } = await smoke(`http://127.0.0.1:${port}`);
      expect(code).toBe(1);
      expect(output).toContain("실패 /api/cases에 solution 없음");
      expect(output).toContain("실패 토큰 없는 POST /api/sessions 401");
    } finally {
      server.close();
    }
  });
});
