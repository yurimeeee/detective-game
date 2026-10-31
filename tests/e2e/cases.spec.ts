import { expect, test, type Page } from "@playwright/test";

import { E2E_CASES, E2E_HIDDEN_ID, E2E_HIDDEN_TITLE, E2E_SECRET_MARKER } from "./seed-data";

const [ALPHA, BETA, GAMMA] = E2E_CASES;
const FORBIDDEN = [E2E_SECRET_MARKER, E2E_HIDDEN_TITLE, "SECRET_SOLUTION_TEXT", "scoringRubric"];

// toHaveText는 재시도하므로 필터 이동 후 목록이 다시 그려질 때까지 기다린다.
function cardTitles(page: Page) {
  return page.getByRole("main").getByRole("listitem").getByRole("heading");
}

test.describe("case list", () => {
  test("shows published cases in recommended order and hides unpublished ones", async ({
    page,
  }) => {
    await page.goto("/cases");
    await expect(page.getByRole("status")).toHaveText("사건 3개");
    await expect(cardTitles(page)).toHaveText([ALPHA.title, BETA.title, GAMMA.title]);
    await expect(page.getByText(E2E_HIDDEN_TITLE)).toHaveCount(0);
  });

  test("a case with a thumbnail shows a loaded image on the card and the detail page", async ({
    page,
  }) => {
    const loaded = (img: HTMLImageElement) => img.complete && img.naturalWidth > 0;
    await page.goto("/cases");
    const card = page.getByRole("listitem").filter({ hasText: "테스트 사건 베타" });
    await expect.poll(() => card.locator("img").evaluate(loaded)).toBe(true);
    await card.getByRole("link").click();
    await expect.poll(() => page.locator("article img").first().evaluate(loaded)).toBe(true);
  });

  test("genre filter updates the URL and marks the active option @mobile", async ({ page }) => {
    await page.goto("/cases");
    const genre = page.getByRole("list", { name: "장르" });
    await genre.getByRole("link", { name: "범죄" }).click();
    await expect(page).toHaveURL(/\/cases\?genre=crime$/);
    await expect(genre.getByRole("link", { name: "범죄" })).toHaveAttribute("aria-current", "true");
    await expect(page.getByRole("status")).toHaveText("사건 1개");
    await expect(cardTitles(page)).toHaveText([BETA.title]);
  });

  test("sorting keeps the current filter", async ({ page }) => {
    await page.goto("/cases?sort=easy-first");
    await expect(cardTitles(page)).toHaveText([BETA.title, GAMMA.title, ALPHA.title]);
    await page.getByRole("list", { name: "정렬" }).getByRole("link", { name: "짧은 순" }).click();
    await expect(page).toHaveURL(/sort=short-first/);
    await expect(cardTitles(page)).toHaveText([GAMMA.title, BETA.title, ALPHA.title]);
  });

  test("a filter with no results offers a reset", async ({ page }) => {
    await page.goto("/cases?genre=horror");
    // 스트리밍 중 숨겨진 사본을 피하려고 본문(#main) 안에서만 찾는다.
    await expect(page.locator("#main").getByText("조건에 맞는 사건이 없습니다")).toBeVisible();
    await page.getByRole("link", { name: "필터 초기화" }).click();
    await expect(page).toHaveURL(/\/cases$/);
    await expect(page.getByRole("status")).toHaveText("사건 3개");
  });

  test("an invalid filter value shows a recoverable message", async ({ page }) => {
    await page.goto("/cases?genre=romance");
    await expect(page.locator("#main").getByText("필터 값이 올바르지 않습니다")).toBeVisible();
    await expect(page.getByRole("link", { name: "필터 초기화" })).toBeVisible();
  });
});

test.describe("case detail", () => {
  test("shows public fields and sets the page title", async ({ page }) => {
    await page.goto(`/cases/${ALPHA.id}`);
    await expect(page.getByRole("heading", { level: 1, name: ALPHA.title })).toBeVisible();
    await expect(page.getByRole("region", { name: "사건 개요" })).toContainText(ALPHA.intro);
    await expect(page).toHaveTitle(new RegExp(ALPHA.title));
    await expect(page.getByRole("button", { name: "사건 시작하기" })).toBeVisible();
  });

  test("an unpublished case is indistinguishable from a missing one", async ({ page }) => {
    await page.goto(`/cases/${E2E_HIDDEN_ID}`);
    await expect(page.getByText("페이지를 찾을 수 없습니다")).toBeVisible();
    await expect(page.getByText(E2E_HIDDEN_TITLE)).toHaveCount(0);
  });
});

test.describe("no secret exposure", () => {
  for (const path of ["/cases", `/cases/${BETA.id}`, `/cases/${E2E_HIDDEN_ID}`, "/api/cases"]) {
    test(`raw response of ${path} contains no secrets`, async ({ request }) => {
      const res = await request.get(path);
      const text = await res.text();
      for (const marker of FORBIDDEN) expect(text).not.toContain(marker);
    });
  }

  test("API detail returns public fields and hides unpublished cases", async ({ request }) => {
    const ok = await request.get(`/api/cases/${BETA.id}`);
    expect(ok.status()).toBe(200);
    const text = await ok.text();
    for (const marker of FORBIDDEN) expect(text).not.toContain(marker);

    const hidden = await request.get(`/api/cases/${E2E_HIDDEN_ID}`);
    expect(hidden.status()).toBe(404);
    expect(await hidden.json()).toMatchObject({ code: "NOT_FOUND" });
  });

  test("API rejects unknown filter values", async ({ request }) => {
    const res = await request.get("/api/cases?difficulty=impossible");
    expect(res.status()).toBe(400);
    expect(await res.json()).toMatchObject({ code: "INVALID_ARGUMENT" });
  });
});
