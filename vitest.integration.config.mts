import path from "node:path";

import { defineConfig } from "vitest/config";

// Firebase Emulator가 필요한 통합 테스트. `pnpm test:integration`(emulators:exec)으로 실행한다.
export default defineConfig({
  resolve: {
    tsconfigPaths: true,
    alias: { "server-only": path.resolve(import.meta.dirname, "tests/server-only-stub.ts") },
  },
  test: {
    environment: "node",
    include: ["tests/integration/**/*.test.ts"],
    fileParallelism: false,
    testTimeout: 20_000,
    hookTimeout: 30_000,
  },
});
