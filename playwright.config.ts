import { defineConfig, devices } from "@playwright/test";

const PORT = Number(process.env.PORT ?? 3100);
const baseURL = `http://127.0.0.1:${PORT}`;

// E2E는 `pnpm test:e2e`(firebase emulators:exec) 안에서 실행된다. 에뮬레이터 전용 공개 설정만 주입한다.
const E2E_ENV = {
  NEXT_PUBLIC_FIREBASE_API_KEY: "demo-api-key",
  NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN: "demo-migung.firebaseapp.com",
  NEXT_PUBLIC_FIREBASE_PROJECT_ID: "demo-migung",
  NEXT_PUBLIC_FIREBASE_APP_ID: "demo-app-id",
  NEXT_PUBLIC_USE_FIREBASE_EMULATOR: "true",
  NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_HOST: "127.0.0.1:9099",
  FIREBASE_PROJECT_ID: "demo-migung",
  FIREBASE_AUTH_EMULATOR_HOST: process.env.FIREBASE_AUTH_EMULATOR_HOST ?? "127.0.0.1:9099",
  FIRESTORE_EMULATOR_HOST: process.env.FIRESTORE_EMULATOR_HOST ?? "127.0.0.1:8080",
  // 실제 Claude API를 절대 호출하지 않는다.
  AI_PROVIDER: "mock",
  // next start는 .env.production.local을 읽지만 이미 있는 값은 덮어쓰지 않는다. 운영 값이 섞이지 않게 비워 둔다.
  APP_ENV: "",
  ANTHROPIC_API_KEY: "",
  FIREBASE_CLIENT_EMAIL: "",
  FIREBASE_PRIVATE_KEY: "",
  AI_DAILY_JUDGE_LIMIT: "",
  AI_DAILY_GRADE_LIMIT: "",
};

export default defineConfig({
  testDir: "./tests/e2e",
  // 에뮬레이터에 E2E 전용 사건을 시드한다(tests/e2e/seed-data.ts).
  globalSetup: "./tests/e2e/global-setup.ts",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  reporter: process.env.CI ? "github" : "list",
  use: { baseURL, trace: "on-first-retry" },
  projects: [
    { name: "desktop-chromium", use: { ...devices["Desktop Chrome"] } },
    // 터치·모바일 UA 에뮬레이션은 @mobile 태그 테스트만 실행한다. 너비별 검사는 responsive.spec.ts가 담당.
    { name: "mobile-chromium", use: { ...devices["Pixel 7"] }, grep: /@mobile/ },
  ],
  webServer: {
    command: `pnpm build && pnpm check:bundle && pnpm start --port ${PORT}`,
    env: E2E_ENV,
    url: baseURL,
    // 다른 환경변수로 띄운 서버를 재사용하지 않도록 항상 새로 빌드·기동한다.
    reuseExistingServer: false,
    timeout: 180_000,
  },
});
