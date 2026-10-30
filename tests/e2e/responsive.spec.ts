import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

import { addQuestions, adminDb, startCase } from "./helpers";

// "/play"은 실제 세션을 시작해 연다(질문 기록 12개 주입). "/result"는 포기한 세션의 결과 화면이다.
const ROUTES = [
  { path: "/", ready: "heading" },
  { path: "/cases", ready: "heading" },
  { path: "/cases/e2e-beta", ready: "heading" },
  { path: "/play", ready: "log" },
  { path: "/result", ready: "heading" },
  { path: "/history", ready: "heading" },
  { path: "/cases/does-not-exist", ready: "text" },
] as const;

const WIDTHS = [360, 390, 768, 1024, 1440];

async function gotoReady(page: Page, route: (typeof ROUTES)[number]) {
  if (route.path === "/play") {
    await addQuestions(await startCase(page, "e2e-beta"), 12);
    await page.reload();
  } else if (route.path === "/result") {
    const sessionId = await startCase(page, "e2e-beta");
    await adminDb().doc(`gameSessions/${sessionId}`).update({ status: "GAVE_UP" });
    await page.goto(`/result/${sessionId}`);
  } else {
    await page.goto(route.path);
  }
  if (route.ready === "log") await expect(page.getByRole("log")).toBeVisible();
  else if (route.ready === "text")
    await expect(page.getByText("페이지를 찾을 수 없습니다")).toBeVisible();
  else await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
}

for (const width of WIDTHS) {
  test.describe(`${width}px`, () => {
    test.use({ viewport: { width, height: width < 768 ? 800 : 900 } });

    for (const route of ROUTES) {
      test(`${route.path} has no horizontal overflow`, async ({ page }) => {
        await gotoReady(page, route);
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        );
        expect(overflow).toBeLessThanOrEqual(0);
      });
    }
  });
}

test.describe("accessibility (axe, WCAG 2.2 AA)", () => {
  for (const width of [390, 1440]) {
    for (const route of ROUTES) {
      test(`${route.path} @ ${width}px`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        await gotoReady(page, route);
        const results = await new AxeBuilder({ page })
          .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
          .analyze();
        expect(results.violations.map((v) => `${v.id}: ${v.nodes.length}`)).toEqual([]);
      });
    }
  }
});

test.describe("keyboard", () => {
  test("first Tab reveals the skip link and it moves focus to main", async ({ page }) => {
    await page.goto("/cases");
    await page.keyboard.press("Tab");
    const skip = page.getByRole("link", { name: "본문으로 건너뛰기" });
    await expect(skip).toBeFocused();
    await expect(skip).toBeInViewport();
    await page.keyboard.press("Enter");
    await expect(page.locator("#main")).toBeFocused();
  });

  test("case cards are reachable by keyboard with a visible focus ring", async ({ page }) => {
    await page.goto("/cases");
    const link = page.getByRole("link", { name: "테스트 사건 알파" });
    await link.focus();
    await expect(link).toBeFocused();
    const outline = await link.evaluate(
      (el) => getComputedStyle(el.closest("[data-slot=card]")!).boxShadow,
    );
    expect(outline).not.toBe("none");
  });
});

test.describe("play layout", () => {
  for (const name of ["힌트", "노트"]) {
    test(`the open ${name} sheet has no axe violations and fits a small phone`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 360, height: 640 });
      await startCase(page);
      await page.getByRole("button", { name, exact: true }).click();
      const sheet = page.getByRole("dialog");
      await expect(sheet).toBeVisible();
      const box = await sheet.boundingBox();
      expect(box!.x).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width).toBeLessThanOrEqual(360);
      expect(box!.y).toBeGreaterThanOrEqual(0);
      const results = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
        .analyze();
      expect(results.violations).toEqual([]);
    });
  }

  test("desktop shows case panel and conversation side by side", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await startCase(page);
    const aside = await page.getByRole("complementary", { name: "사건 정보" }).boundingBox();
    const chat = await page.getByRole("region", { name: "질문 대화" }).boundingBox();
    expect(aside && chat).toBeTruthy();
    expect(aside!.x + aside!.width).toBeLessThanOrEqual(chat!.x);
  });

  test("mobile keeps the composer pinned in the viewport while the log scrolls", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 640 });
    await addQuestions(await startCase(page), 20);
    await page.reload();
    const log = page.getByRole("log", { name: "질문 기록" });
    await expect(log.getByText("기록된 답변 20", { exact: true })).toBeInViewport();
    await expect(page.getByRole("textbox", { name: "질문 입력" })).toBeInViewport();
    await expect(page.getByRole("button", { name: "질문하기" })).toBeInViewport();
    // 기록은 내부에서만 스크롤되고 페이지 자체는 스크롤되지 않는다.
    const logScrolls = await log.evaluate((el) => el.scrollHeight > el.clientHeight);
    expect(logScrolls).toBe(true);
    const pageScroll = await page.evaluate(
      () => document.documentElement.scrollHeight - window.innerHeight,
    );
    expect(pageScroll).toBeLessThanOrEqual(0);
  });
});
