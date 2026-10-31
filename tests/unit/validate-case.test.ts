import { existsSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { normalizeQuestion, validateCaseBundle } from "@/server/content/validate-case";

import { asApproved, caseFileNames, loadCase, readJson } from "../fixtures/content";

const errorsOf = (file: unknown, regression?: unknown) =>
  validateCaseBundle(file, regression).errors;

describe("content files on disk", () => {
  it.each(caseFileNames())("%s validates with no errors", (id) => {
    const report = validateCaseBundle(
      readJson(`cases/${id}.json`),
      readJson(`regression/${id}.json`),
      {
        expectedId: id,
      },
    );
    expect(report.errors).toEqual([]);
  });

  it.each(caseFileNames())("%s, if APPROVED, records a human reviewer", (id) => {
    const { status, reviewedBy, reviewedAt } = (
      readJson(`cases/${id}.json`) as {
        validation: { status: string; reviewedBy?: string; reviewedAt?: string };
      }
    ).validation;
    if (status !== "APPROVED") return;
    expect(reviewedBy).toBeTruthy();
    expect(reviewedBy).not.toMatch(/claude/i);
    expect(reviewedAt).toBeTruthy();
  });

  it.each(caseFileNames())("%s has a thumbnail file that exists", (id) => {
    const { thumbnailUrl } = readJson(`cases/${id}.json`) as { thumbnailUrl?: string };
    expect(thumbnailUrl).toBe(`/case-images/${id}.jpg`);
    expect(existsSync(path.resolve("public", `case-images/${id}.jpg`))).toBe(true);
  });

  it("the example draft stays DRAFT and is blocked", () => {
    const example = readJson("examples/case-001-draft.json") as { validation: { status: string } };
    expect(example.validation.status).toBe("DRAFT");
    const report = validateCaseBundle(example);
    expect(report.seedable).toBe(false);
    expect(report.errors.length).toBeGreaterThan(0);
  });
});

describe("approval gate", () => {
  it("DRAFT is valid but not seedable", () => {
    const { file, regression } = loadCase();
    expect(validateCaseBundle(file, regression)).toMatchObject({
      errors: [],
      seedable: false,
      status: "DRAFT",
    });
  });

  it("APPROVED with reviewer and no open issues is seedable", () => {
    const { file, regression } = loadCase();
    expect(validateCaseBundle(asApproved(file), regression).seedable).toBe(true);
  });

  it("APPROVED requires a recorded human reviewer", () => {
    const { file, regression } = loadCase();
    const approved = asApproved(file);
    delete approved.validation.reviewedBy;
    expect(errorsOf(approved, regression)).toContainEqual(expect.stringContaining("reviewedBy"));
  });

  it("APPROVED cannot list open issues", () => {
    const { file, regression } = loadCase();
    const approved = asApproved(file);
    approved.validation.issues = ["unresolved"];
    expect(errorsOf(approved, regression)).toContainEqual(expect.stringContaining("open issues"));
  });

  it("file name must match id", () => {
    const { file, regression } = loadCase();
    expect(validateCaseBundle(file, regression, { expectedId: "other" }).errors).toContainEqual(
      expect.stringContaining("does not match file name"),
    );
  });
});

describe("structural checks", () => {
  it("requires 25+ question examples", () => {
    const { file, regression } = loadCase();
    file.qaExamples = (file.qaExamples as unknown[]).slice(0, 24);
    expect(errorsOf(file, regression)).toContainEqual("qaExamples: 24 < 25");
  });

  it("requires exactly 3 hints and a 100-point rubric", () => {
    const { file, regression } = loadCase();
    file.hints = ["a", "b"];
    (file.scoringRubric as { points: number }[])[0].points = 10;
    const errors = errorsOf(file, regression).join("\n");
    expect(errors).toContain("hints");
    expect(errors).toContain("sum to 100");
  });

  it("rejects missing fields", () => {
    const { file, regression } = loadCase();
    delete file.solution;
    const report = validateCaseBundle(file, regression);
    expect(report.status).toBe("INVALID");
    expect(report.errors).toContainEqual(expect.stringContaining("solution"));
  });

  it("YES/NO examples must cite existing facts", () => {
    const { file, regression } = loadCase();
    const qa = file.qaExamples as { rationale: string; verdict: string }[];
    qa[0].rationale = "근거 없음";
    qa[1].rationale = "F99";
    const errors = errorsOf(file, regression);
    expect(errors).toContainEqual(expect.stringContaining("needs a fact reference"));
    expect(errors).toContainEqual(expect.stringContaining("unknown fact F99"));
  });

  it("detects conflicting verdicts for the same question (ignoring spacing/punctuation)", () => {
    const { file, regression } = loadCase();
    const qa = file.qaExamples as { question: string; verdict: string; rationale: string }[];
    qa.push({
      question: `${qa[0].question.replace("?", "")}  ?`,
      verdict: qa[0].verdict === "YES" ? "NO" : "YES",
      rationale: "F6",
    });
    expect(errorsOf(file, regression)).toContainEqual(
      expect.stringContaining("conflicting verdicts"),
    );
  });

  it("flags a hint that reveals the solution verbatim", () => {
    const { file, regression } = loadCase();
    (file.hints as string[])[2] = file.solution as string;
    expect(errorsOf(file, regression)).toContainEqual(
      expect.stringContaining("hint equals the solution"),
    );
  });
});

describe("regression data", () => {
  it("is required", () => {
    const { file } = loadCase();
    expect(errorsOf(file)).toContainEqual("regression: missing regression file");
  });

  it("negated variants must flip YES/NO", () => {
    const { file, regression } = loadCase();
    const items = regression.items as { polarity: string; expected: string }[];
    const negated = items.find((i) => i.polarity === "negated")!;
    negated.expected = negated.expected === "YES" ? "NO" : "YES";
    expect(errorsOf(file, regression)).toContainEqual(expect.stringContaining("should be"));
  });

  it("must agree with qaExamples for identical questions", () => {
    const { file, regression } = loadCase();
    const items = regression.items as { polarity: string; expected: string; group: string }[];
    const base = items.find((i) => i.group === "culprit" && i.polarity === "base")!;
    base.expected = "NO";
    expect(errorsOf(file, regression)).toContainEqual(
      expect.stringContaining("but qaExamples say YES"),
    );
  });

  it("needs at least 10 paraphrase/negation variants", () => {
    const { file, regression } = loadCase();
    regression.items = (regression.items as { polarity: string }[]).filter(
      (i) => i.polarity === "base",
    );
    expect(errorsOf(file, regression)).toContainEqual(expect.stringContaining("variants < 10"));
  });

  it("references only existing facts", () => {
    const { file, regression } = loadCase();
    (regression.items as { factIds: string[] }[])[0].factIds = ["F404"];
    expect(errorsOf(file, regression)).toContainEqual(expect.stringContaining("unknown fact F404"));
  });
});

describe("normalizeQuestion", () => {
  it("ignores whitespace, punctuation and case", () => {
    expect(normalizeQuestion("  손님은 돈을 냈나요 ? ")).toBe(
      normalizeQuestion("손님은돈을냈나요?"),
    );
    expect(normalizeQuestion("CCTV가 있나요?")).toBe(normalizeQuestion("cctv가 있나요"));
  });
});
