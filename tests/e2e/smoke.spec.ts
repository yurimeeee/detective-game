import { expect, test } from "@playwright/test";

test("home → case list → detail → play @mobile", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveTitle("MIGUNG");
  await page.getByRole("link", { name: "사건 둘러보기" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "사건 목록" })).toBeVisible();

  await page.getByRole("link", { name: "미리보기 사건 A" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "미리보기 사건 A" })).toBeVisible();

  await page.getByRole("button", { name: "사건 시작하기" }).click();
  await expect(page.getByRole("log", { name: "질문 기록" })).toBeVisible();
});

test("unknown case shows not-found state", async ({ page }) => {
  await page.goto("/cases/does-not-exist");
  await expect(page.getByText("페이지를 찾을 수 없습니다")).toBeVisible();
});
