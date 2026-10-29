import { describe, expect, it } from "vitest";

import { canTransitionContent, isPublishable } from "@/domain/content-status";
import { CONTENT_STATUSES } from "@/server/schemas/case-docs";

describe("content status", () => {
  it("only APPROVED is publishable", () => {
    expect(CONTENT_STATUSES.filter(isPublishable)).toEqual(["APPROVED"]);
  });

  it.each([
    ["DRAFT", "APPROVED", true],
    ["DRAFT", "REVISE", true],
    ["DRAFT", "REJECTED", true],
    ["REVISE", "DRAFT", true],
    ["REVISE", "APPROVED", false],
    ["APPROVED", "REVISE", true],
    ["APPROVED", "DRAFT", false],
    ["REJECTED", "DRAFT", false],
    ["REJECTED", "APPROVED", false],
  ] as const)("%s → %s = %s", (from, to, expected) => {
    expect(canTransitionContent(from, to)).toBe(expected);
  });
});
