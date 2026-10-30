import { describe, expect, it } from "vitest";

import {
  DEFAULT_GRADER_MODEL,
  DEFAULT_JUDGE_MODEL,
  parseAiEnv,
  parseServerEnv,
} from "@/server/env";

const FAKE_KEY = "-----BEGIN PRIVATE KEY-----\\nFAKEKEYDATA\\n-----END PRIVATE KEY-----\\n";

describe("parseServerEnv", () => {
  it("allows missing credentials when emulator hosts are set", () => {
    const env = parseServerEnv({
      FIREBASE_PROJECT_ID: "demo-migung",
      FIREBASE_AUTH_EMULATOR_HOST: "127.0.0.1:9099",
    });
    expect(env.useEmulator).toBe(true);
    expect(env.clientEmail).toBeUndefined();
  });

  it("falls back to GCLOUD_PROJECT (set by emulators:exec)", () => {
    const env = parseServerEnv({
      GCLOUD_PROJECT: "demo-migung",
      FIRESTORE_EMULATOR_HOST: "127.0.0.1:8080",
    });
    expect(env.projectId).toBe("demo-migung");
  });

  it("requires service account credentials outside the emulator", () => {
    expect(() => parseServerEnv({ FIREBASE_PROJECT_ID: "real-project" })).toThrow(
      /FIREBASE_CLIENT_EMAIL and FIREBASE_PRIVATE_KEY are required/,
    );
  });

  it.each([{ VERCEL_ENV: "production" }, { APP_ENV: "production" }])(
    "refuses emulator mode in a production deployment (%o)",
    (deploy) => {
      expect(() =>
        parseServerEnv({
          FIREBASE_PROJECT_ID: "real-project",
          FIREBASE_CLIENT_EMAIL: "svc@real-project.iam.gserviceaccount.com",
          FIREBASE_PRIVATE_KEY: FAKE_KEY,
          FIREBASE_AUTH_EMULATOR_HOST: "127.0.0.1:9099",
          ...deploy,
        }),
      ).toThrow(/emulator hosts are set in a production deployment/);
    },
  );

  it("restores escaped newlines in the private key", () => {
    const env = parseServerEnv({
      FIREBASE_PROJECT_ID: "real-project",
      FIREBASE_CLIENT_EMAIL: "svc@real-project.iam.gserviceaccount.com",
      FIREBASE_PRIVATE_KEY: FAKE_KEY,
    });
    expect(env.privateKey).toContain("\nFAKEKEYDATA\n");
    expect(env.useEmulator).toBe(false);
  });

  it("never includes secret values in validation errors", () => {
    try {
      parseServerEnv({
        FIREBASE_PROJECT_ID: "real-project",
        FIREBASE_CLIENT_EMAIL: "not-an-email",
        FIREBASE_PRIVATE_KEY: FAKE_KEY,
      });
      expect.unreachable();
    } catch (error) {
      expect(String(error)).not.toContain("FAKEKEYDATA");
      expect(String(error)).not.toContain("not-an-email");
    }
  });
});

describe("parseAiEnv", () => {
  it("defaults to the free mock", () => {
    expect(parseAiEnv({})).toMatchObject({
      provider: "mock",
      judgeModel: DEFAULT_JUDGE_MODEL,
      graderModel: DEFAULT_GRADER_MODEL,
    });
  });
  it("requires a key for the real provider and never echoes values", () => {
    expect(() => parseAiEnv({ AI_PROVIDER: "anthropic" })).toThrow(/ANTHROPIC_API_KEY is required/);
    expect(parseAiEnv({ AI_PROVIDER: "anthropic", ANTHROPIC_API_KEY: "k" }).provider).toBe(
      "anthropic",
    );
  });
  it("refuses the mock judge in production", () => {
    expect(() => parseAiEnv({ VERCEL_ENV: "production" })).toThrow(/mock is not allowed/);
    expect(() => parseAiEnv({ APP_ENV: "production", AI_PROVIDER: "mock" })).toThrow();
  });
  it("defaults the daily AI limits and accepts 0 as a kill switch", () => {
    const defaults = parseAiEnv({});
    expect([defaults.dailyJudgeLimit, defaults.dailyGradeLimit]).toEqual([2000, 200]);
    const off = parseAiEnv({ AI_DAILY_JUDGE_LIMIT: "0", AI_DAILY_GRADE_LIMIT: "5" });
    expect([off.dailyJudgeLimit, off.dailyGradeLimit]).toEqual([0, 5]);
  });

  it("treats a blank daily limit as unset, not as the kill switch", () => {
    expect(parseAiEnv({ AI_DAILY_JUDGE_LIMIT: "  " }).dailyJudgeLimit).toBe(2000);
  });

  it("rejects an invalid daily limit instead of running without a cap", () => {
    expect(() => parseAiEnv({ AI_DAILY_JUDGE_LIMIT: "많이" })).toThrow(/Invalid AI environment/);
    expect(() => parseAiEnv({ AI_DAILY_GRADE_LIMIT: "-1" })).toThrow(/Invalid AI environment/);
  });

  it("rejects an unknown provider", () => {
    expect(() => parseAiEnv({ AI_PROVIDER: "other" })).toThrow(/Invalid AI environment/);
  });
});
