import { describe, expect, it } from "vitest";

import { parseServerEnv } from "@/server/env";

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
