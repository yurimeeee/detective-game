// @vitest-environment node
import { readFileSync } from "node:fs";

import { describe, expect, it, vi } from "vitest";

import { enforceAppCheck } from "@/server/auth/app-check";
import { checkReleaseContent, checkReleaseEnv, MIN_APPROVED_CASES } from "@/server/release-check";

import { resolveSeedTarget } from "../../scripts/cases/seed-target";

import { caseFileNames, loadCase } from "../fixtures/content";

const FAKE_KEY = "FAKE_PRIVATE_KEY_VALUE";
const GOOD = {
  FIREBASE_PROJECT_ID: "migung-prod",
  FIREBASE_CLIENT_EMAIL: "svc@migung-prod.iam.gserviceaccount.com",
  FIREBASE_PRIVATE_KEY: FAKE_KEY,
  NEXT_PUBLIC_FIREBASE_API_KEY: "public",
  NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN: "migung-prod.firebaseapp.com",
  NEXT_PUBLIC_FIREBASE_PROJECT_ID: "migung-prod",
  NEXT_PUBLIC_FIREBASE_APP_ID: "app",
  AI_PROVIDER: "anthropic",
  ANTHROPIC_API_KEY: "FAKE_ANTHROPIC_VALUE",
  AI_DAILY_JUDGE_LIMIT: "2000",
  AI_DAILY_GRADE_LIMIT: "200",
  APP_CHECK_ENFORCE: "true",
  NEXT_PUBLIC_RECAPTCHA_SITE_KEY: "site",
};

describe("checkReleaseEnv", () => {
  it("passes a complete production configuration", () => {
    expect(checkReleaseEnv(GOOD)).toEqual({ errors: [], warnings: [] });
  });

  it.each([
    ["emulator hosts", { FIRESTORE_EMULATOR_HOST: "127.0.0.1:8080" }, /emulator/],
    ["the mock provider", { AI_PROVIDER: "mock" }, /mock/],
    ["a missing API key", { ANTHROPIC_API_KEY: undefined }, /ANTHROPIC_API_KEY/],
    ["missing admin credentials", { FIREBASE_PRIVATE_KEY: undefined }, /FIREBASE_PRIVATE_KEY/],
    ["the client emulator flag", { NEXT_PUBLIC_USE_FIREBASE_EMULATOR: "true" }, /EMULATOR/],
    ["a missing client variable", { NEXT_PUBLIC_FIREBASE_APP_ID: "" }, /APP_ID/],
    ["a demo project", { FIREBASE_PROJECT_ID: "demo-migung" }, /demo/],
    ["mixed projects", { NEXT_PUBLIC_FIREBASE_PROJECT_ID: "migung-dev" }, /differ/],
    ["App Check without a site key", { NEXT_PUBLIC_RECAPTCHA_SITE_KEY: "" }, /RECAPTCHA/],
    ["an invalid AI limit", { AI_DAILY_JUDGE_LIMIT: "많이" }, /Invalid AI environment/],
  ])("rejects %s", (_name, change, pattern) => {
    const { errors } = checkReleaseEnv({ ...GOOD, ...change });
    expect(errors.join("\n")).toMatch(pattern);
  });

  it("warns about App Check being off, default caps and a dev-looking project", () => {
    const { errors, warnings } = checkReleaseEnv({
      ...GOOD,
      APP_CHECK_ENFORCE: "false",
      AI_DAILY_JUDGE_LIMIT: "",
      FIREBASE_PROJECT_ID: "migung-dev",
      NEXT_PUBLIC_FIREBASE_PROJECT_ID: "migung-dev",
    });
    expect(errors).toEqual([]);
    expect(warnings.join("\n")).toMatch(/APP_CHECK_ENFORCE/);
    expect(warnings.join("\n")).toMatch(/AI_DAILY_JUDGE_LIMIT/);
    expect(warnings.join("\n")).toMatch(/non-production/);
  });

  it("never prints secret values", () => {
    const report = checkReleaseEnv({
      ...GOOD,
      FIRESTORE_EMULATOR_HOST: "x",
      AI_PROVIDER: "nope",
    });
    const text = JSON.stringify(report);
    expect(report.errors.length).toBeGreaterThan(0);
    expect(text).not.toContain(FAKE_KEY);
    expect(text).not.toContain("FAKE_ANTHROPIC_VALUE");
  });
});

describe("checkReleaseContent", () => {
  const onDisk = (id: string) => ({
    file: JSON.parse(readFileSync(`content/cases/${id}.json`, "utf8")),
    regression: JSON.parse(readFileSync(`content/regression/${id}.json`, "utf8")),
    expectedId: id,
  });

  it("a DRAFT does not count, so too few approved cases block a release", () => {
    const { file, regression } = loadCase();
    const report = checkReleaseContent([{ file, regression, expectedId: "snoring-passenger" }]);
    expect(report.approved).toEqual([]);
    expect(report.errors).toEqual([`APPROVED cases: 0 < ${MIN_APPROVED_CASES}`]);
    expect(report.warnings[0]).toContain("DRAFT");
  });

  it("the case files on disk meet the approved case minimum", () => {
    const report = checkReleaseContent(caseFileNames().map(onDisk));
    expect(report.errors).toEqual([]);
    expect(report.approved.length).toBeGreaterThanOrEqual(MIN_APPROVED_CASES);
  });
});

describe("resolveSeedTarget", () => {
  const real = { FIREBASE_PROJECT_ID: "migung-prod" };
  const emulator = { FIRESTORE_EMULATOR_HOST: "127.0.0.1:8080" };

  it("defaults to the emulator with a demo project", () => {
    expect(resolveSeedTarget(emulator, [])).toEqual({ kind: "emulator", projectId: "demo-migung" });
  });

  it("refuses a real project id alongside emulator settings", () => {
    expect(resolveSeedTarget({ ...emulator, ...real }, [])).toHaveProperty("error");
    expect(resolveSeedTarget(emulator, ["--confirm-project=migung-prod"])).toHaveProperty("error");
  });

  it("refuses a real project without a matching confirmation", () => {
    expect(resolveSeedTarget(real, [])).toHaveProperty("error");
    expect(resolveSeedTarget(real, ["--confirm-project=other"])).toHaveProperty("error");
    expect(resolveSeedTarget({}, ["--confirm-project=migung-prod"])).toHaveProperty("error");
    expect(
      resolveSeedTarget({ FIREBASE_PROJECT_ID: "demo-x" }, ["--confirm-project=demo-x"]),
    ).toHaveProperty("error");
  });

  it("allows a real project only when the confirmation matches", () => {
    expect(resolveSeedTarget(real, ["--confirm-project=migung-prod"])).toEqual({
      kind: "real",
      projectId: "migung-prod",
    });
  });
});

describe("enforceAppCheck", () => {
  const request = (token?: string) =>
    new Request("http://x", { headers: token ? { "x-firebase-appcheck": token } : {} });

  it("does nothing while off, and never calls the verifier", async () => {
    const verify = vi.fn();
    await expect(enforceAppCheck(request(), false, verify)).resolves.toBeUndefined();
    expect(verify).not.toHaveBeenCalled();
  });

  it("requires a token when enforced", async () => {
    await expect(enforceAppCheck(request(), true, vi.fn())).rejects.toMatchObject({
      status: 403,
      reason: "missing app check token",
    });
  });

  it("rejects a token the verifier refuses, without echoing it", async () => {
    const verify = vi
      .fn()
      .mockRejectedValue(Object.assign(new Error("bad"), { code: "app-check/x" }));
    const error = await enforceAppCheck(request("SECRET_TOKEN"), true, verify).catch((e) => e);
    expect(error.status).toBe(403);
    expect(error.reason).toBe("app check rejected (app-check/x)");
    expect(JSON.stringify([error.message, error.reason])).not.toContain("SECRET_TOKEN");
  });

  it("accepts a valid token", async () => {
    const verify = vi.fn().mockResolvedValue({});
    await expect(enforceAppCheck(request("good"), true, verify)).resolves.toBeUndefined();
    expect(verify).toHaveBeenCalledWith("good");
  });
});
