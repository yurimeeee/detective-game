import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const ROUTES = [
  { path: "/", ready: "heading" },
  { path: "/cases", ready: "heading" },
  { path: "/cases/preview-2", ready: "heading" },
  { path: "/play/preview-session", ready: "log" },
  { path: "/result/preview-session", ready: "heading" },
  { path: "/cases/does-not-exist", ready: "text" },
] as const;

const WIDTHS = [360, 390, 768, 1024, 1440];

async function gotoReady(page: Page, route: (typeof ROUTES)[number]) {
  await page.goto(route.path);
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
    const link = page.getByRole("link", { name: "미리보기 사건 A" });
    await link.focus();
    await expect(link).toBeFocused();
    const outline = await link.evaluate(
      (el) => getComputedStyle(el.closest("[data-slot=card]")!).boxShadow,
    );
    expect(outline).not.toBe("none");
  });
});

test.describe("play layout", () => {
  test("desktop shows case panel and conversation side by side", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/play/preview-session");
    const aside = await page.getByRole("complementary", { name: "사건 정보" }).boundingBox();
    const chat = await page.getByRole("region", { name: "질문 대화" }).boundingBox();
    expect(aside && chat).toBeTruthy();
    expect(aside!.x + aside!.width).toBeLessThanOrEqual(chat!.x);
  });

  test("mobile keeps the composer pinned in the viewport while the log scrolls", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 640 });
    await page.goto("/play/preview-session");
    // role 쿼리는 스트리밍 중 숨겨진 사본을 제외한다.
    const input = page.getByRole("textbox", { name: "질문 입력" });
    const send = page.getByRole("button", { name: "질문하기" });
    // 하이드레이션 전 입력은 React 상태에 반영되지 않으므로, 버튼이 활성화될 때까지 다시 입력한다.
    await expect(async () => {
      await input.fill("하이드레이션 확인");
      await expect(send).toBeEnabled({ timeout: 500 });
    }).toPass();
    await input.fill("");
    for (let i = 0; i < 6; i++) {
      await input.fill(`테스트 질문 ${i + 1}`);
      await input.press("Enter");
      await expect(page.getByText(`테스트 질문 ${i + 1}`)).toBeVisible();
    }
    await expect(page.getByText("테스트 질문 6")).toBeInViewport();
    await expect(input).toBeInViewport();
    await expect(page.getByRole("button", { name: "질문하기" })).toBeInViewport();
    const pageScroll = await page.evaluate(
      () => document.documentElement.scrollHeight - window.innerHeight,
    );
    expect(pageScroll).toBeLessThanOrEqual(0);
  });
});
