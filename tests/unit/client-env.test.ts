import { afterEach, describe, expect, it, vi } from "vitest";

import { readClientEnv } from "@/lib/firebase/client-env";

const BASE = {
  NEXT_PUBLIC_FIREBASE_API_KEY: "demo-api-key",
  NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN: "demo-migung.firebaseapp.com",
  NEXT_PUBLIC_FIREBASE_PROJECT_ID: "demo-migung",
  NEXT_PUBLIC_FIREBASE_APP_ID: "demo-app-id",
};

function stub(values: Record<string, string | undefined>) {
  for (const [k, v] of Object.entries(values)) vi.stubEnv(k, v);
}

describe("readClientEnv", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("parses a complete emulator configuration", () => {
    stub({ ...BASE, NEXT_PUBLIC_USE_FIREBASE_EMULATOR: "true" });
    expect(readClientEnv()).toMatchObject({ projectId: "demo-migung", useEmulator: true });
  });

  it("names missing fields", () => {
    stub({ ...BASE, NEXT_PUBLIC_FIREBASE_API_KEY: "" });
    expect(() => readClientEnv()).toThrow(/apiKey/);
  });

  it("refuses the emulator in a production deployment", () => {
    stub({
      ...BASE,
      NEXT_PUBLIC_USE_FIREBASE_EMULATOR: "true",
      NEXT_PUBLIC_VERCEL_ENV: "production",
    });
    expect(() => readClientEnv()).toThrow(/Invalid Firebase client configuration/);
  });
});
