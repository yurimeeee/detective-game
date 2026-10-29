import { expect, test } from "@playwright/test";

const AUTH_EMULATOR = "**/identitytoolkit.googleapis.com/**";

test.describe("anonymous auth (Auth emulator)", () => {
  test("starting a case signs in anonymously and survives reload @mobile", async ({ page }) => {
    await page.goto("/cases/preview-1");
    await expect(page.getByRole("button", { name: "익명 플레이어" })).toHaveCount(0);

    await page.getByRole("button", { name: "사건 시작하기" }).click();
    await expect(page).toHaveURL(/\/play\/preview-session$/);
    await expect(page.getByRole("button", { name: "익명 플레이어" })).toBeVisible();

    await page.reload();
    await expect(page.getByRole("button", { name: "익명 플레이어" })).toBeVisible();
  });

  test("header fits at 360px when signed in", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await page.goto("/cases/preview-1");
    await page.getByRole("button", { name: "사건 시작하기" }).click();
    await expect(page.getByRole("button", { name: "익명 플레이어" })).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });

  test("sign-out asks for confirmation and clears the session", async ({ page }) => {
    await page.goto("/cases/preview-1");
    await page.getByRole("button", { name: "사건 시작하기" }).click();
    const account = page.getByRole("button", { name: "익명 플레이어" });
    await expect(account).toBeVisible();

    await account.click();
    const dialog = page.getByRole("alertdialog", { name: "로그아웃할까요?" });
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button", { name: "취소" }).click();
    await expect(account).toBeVisible();

    await account.click();
    await page.getByRole("alertdialog").getByRole("button", { name: "로그아웃" }).click();
    await expect(account).toHaveCount(0);
    await page.reload();
    await expect(page.getByRole("button", { name: "익명 플레이어" })).toHaveCount(0);
  });

  test("network failure shows an error with retry, and retry succeeds", async ({ page }) => {
    await page.goto("/cases/preview-1");
    await page.route(AUTH_EMULATOR, (route) => route.abort("internetdisconnected"));

    await page.getByRole("button", { name: "사건 시작하기" }).click();
    await expect(page.getByText("네트워크 연결을 확인한 뒤 다시 시도해 주세요.")).toBeVisible({
      timeout: 10_000,
    });
    await expect(page).toHaveURL(/\/cases\/preview-1$/);

    await page.unroute(AUTH_EMULATOR);
    await page.getByRole("button", { name: "다시 시도" }).click();
    await expect(page).toHaveURL(/\/play\/preview-session$/);
    await expect(page.getByRole("button", { name: "익명 플레이어" })).toBeVisible();
  });
});

test.describe("server token check", () => {
  test("API rejects requests without a valid token", async ({ request }) => {
    const missing = await request.get("/api/me");
    expect(missing.status()).toBe(401);
    expect(await missing.json()).toMatchObject({ code: "UNAUTHENTICATED" });

    const forged = await request.get("/api/me", { headers: { authorization: "Bearer a.b.c" } });
    expect(forged.status()).toBe(401);
  });
});
