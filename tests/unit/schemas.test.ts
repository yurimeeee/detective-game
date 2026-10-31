import { describe, expect, it } from "vitest";

import { toPublicCase } from "@/server/repos/cases-repo";
import { CaseDocSchema, CaseSecretSchema } from "@/server/schemas/case-docs";
import { GameSessionDocSchema } from "@/server/schemas/session-docs";
import { CaseListFilterSchema } from "@/shared/case";
import { QuestionTextSchema } from "@/shared/game";
import { CaseIdSchema, RequestIdSchema } from "@/shared/ids";

import { FIXTURE_CASE_DOC, fixtureSecret } from "../fixtures/cases";

describe("ids", () => {
  it.each(["case-001", "a", "abc-def-9"])("accepts case id %s", (id) => {
    expect(CaseIdSchema.safeParse(id).success).toBe(true);
  });
  it.each(["", "Case", "a_b", "-a", "a-", "a--b", "../x", "a".repeat(65)])(
    "rejects case id %j",
    (id) => {
      expect(CaseIdSchema.safeParse(id).success).toBe(false);
    },
  );
  it("request ids are 8–64 url-safe chars", () => {
    expect(RequestIdSchema.safeParse(crypto.randomUUID()).success).toBe(true);
    expect(RequestIdSchema.safeParse("short").success).toBe(false);
    expect(RequestIdSchema.safeParse("has space 123").success).toBe(false);
  });
});

describe("public case mapping", () => {
  it("strips non-whitelisted fields even if present in the stored document", () => {
    const tainted = CaseDocSchema.parse({ ...FIXTURE_CASE_DOC, solution: "LEAK", hints: ["LEAK"] });
    const publicCase = toPublicCase("test-case", tainted);
    expect(JSON.stringify(publicCase)).not.toContain("LEAK");
    expect(Object.keys(publicCase).sort()).toEqual(
      ["difficulty", "estimatedMinutes", "genre", "id", "intro", "keywordCount", "title"].sort(),
    );
    expect(publicCase).not.toHaveProperty("published");
    expect(publicCase).not.toHaveProperty("contentVersion");
  });
});

describe("CaseSecretSchema", () => {
  it("accepts the fixture", () => {
    expect(CaseSecretSchema.safeParse(fixtureSecret()).success).toBe(true);
  });

  it("requires exactly 3 hints", () => {
    expect(CaseSecretSchema.safeParse({ ...fixtureSecret(), hints: ["a", "b"] }).success).toBe(
      false,
    );
    expect(
      CaseSecretSchema.safeParse({ ...fixtureSecret(), hints: ["a", "b", "c", "d"] }).success,
    ).toBe(false);
  });

  it("requires rubric points to sum to 100 with a required criterion", () => {
    const s = fixtureSecret();
    const r = CaseSecretSchema.safeParse({
      ...s,
      scoringRubric: [{ ...s.scoringRubric[0], points: 50 }],
    });
    expect(r.success).toBe(false);
    const noRequired = s.scoringRubric.map((c) => ({ ...c, required: false }));
    expect(CaseSecretSchema.safeParse({ ...s, scoringRubric: noRequired }).success).toBe(false);
  });

  it("rejects duplicate fact ids and unknown clue references", () => {
    const s = fixtureSecret();
    expect(CaseSecretSchema.safeParse({ ...s, facts: [s.facts[0], s.facts[0]] }).success).toBe(
      false,
    );
    const badQa = [{ ...s.qaExamples[0], clueId: "C9" }];
    expect(CaseSecretSchema.safeParse({ ...s, qaExamples: badQa }).success).toBe(false);
  });

  it("rejects unknown content status", () => {
    const s = fixtureSecret();
    expect(
      CaseSecretSchema.safeParse({ ...s, validation: { status: "PASS", issues: [] } }).success,
    ).toBe(false);
  });
});

describe("session document", () => {
  const valid = {
    userId: "u1",
    caseId: "test-case",
    caseVersion: 1,
    status: "IN_PROGRESS",
    questionCount: 0,
    hintLevel: 0,
    attemptCount: 0,
    startedAt: new Date(),
    lastActivityAt: new Date(),
    version: 0,
  };
  it("accepts a fresh session", () => {
    expect(GameSessionDocSchema.safeParse(valid).success).toBe(true);
  });
  it.each([
    { questionCount: 41 },
    { hintLevel: 4 },
    { attemptCount: 4 },
    { status: "DONE" },
    { score: 101 },
  ])("rejects out-of-range %o", (patch) => {
    expect(GameSessionDocSchema.safeParse({ ...valid, ...patch }).success).toBe(false);
  });
});

describe("user input", () => {
  it("trims questions and enforces 1–200 chars", () => {
    expect(QuestionTextSchema.parse("  질문?  ")).toBe("질문?");
    expect(QuestionTextSchema.safeParse("   ").success).toBe(false);
    expect(QuestionTextSchema.safeParse("가".repeat(201)).success).toBe(false);
  });
  it("case list filter rejects unknown values", () => {
    expect(CaseListFilterSchema.safeParse({ genre: "romance" }).success).toBe(false);
    expect(CaseListFilterSchema.parse({})).toEqual({});
  });
});
