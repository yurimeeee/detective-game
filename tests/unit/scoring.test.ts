import { describe, expect, it } from "vitest";

import { computeScore } from "@/domain/scoring";

const rubric = [
  { id: "R1", points: 50, required: true },
  { id: "R2", points: 30, required: false },
  { id: "R3", points: 20, required: false },
];
const met = (...ids: string[]) => ids.map((criterionId) => ({ criterionId, met: true }));

describe("computeScore", () => {
  it("sums met criteria and passes at 80 with required met", () => {
    expect(computeScore(rubric, met("R1", "R2"))).toEqual({
      score: 80,
      passed: true,
      missingRequired: [],
    });
  });

  it("fails below 80 even with required met", () => {
    expect(computeScore(rubric, met("R1", "R3"))).toMatchObject({ score: 70, passed: false });
  });

  it("fails when a required criterion is missing regardless of score", () => {
    const rubric2 = [
      { id: "R1", points: 15, required: true },
      { id: "R2", points: 85, required: false },
    ];
    expect(computeScore(rubric2, met("R2"))).toEqual({
      score: 85,
      passed: false,
      missingRequired: ["R1"],
    });
  });

  it("ignores unknown criteria and duplicate results", () => {
    const results = [...met("R1", "R1", "R2"), { criterionId: "R999", met: true }];
    expect(computeScore(rubric, results).score).toBe(80);
  });

  it("treats explicit met:false and missing results as unmet", () => {
    expect(computeScore(rubric, [{ criterionId: "R1", met: false }])).toMatchObject({
      score: 0,
      passed: false,
      missingRequired: ["R1"],
    });
  });
});
