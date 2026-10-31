import { describe, expect, it } from "vitest";

import { caseListHref } from "@/components/case/case-filters";
import { parseCaseListQuery, sortCases, type PublicCaseSummary } from "@/shared/case";

const base = { intro: "도입문", genre: "mystery", keywordCount: 3 } as const;
const CASES: PublicCaseSummary[] = [
  { ...base, id: "a", title: "A", difficulty: "hard", estimatedMinutes: 40 },
  { ...base, id: "b", title: "B", difficulty: "easy", estimatedMinutes: 25 },
  { ...base, id: "c", title: "C", difficulty: "medium", estimatedMinutes: 10 },
  { ...base, id: "d", title: "D", difficulty: "easy", estimatedMinutes: 10 },
];

describe("parseCaseListQuery", () => {
  it("accepts known values from a record or URLSearchParams", () => {
    expect(
      parseCaseListQuery({ genre: "crime", difficulty: "easy", sort: "short-first" }).data,
    ).toEqual({ genre: "crime", difficulty: "easy", sort: "short-first" });
    expect(parseCaseListQuery(new URLSearchParams("genre=horror")).data).toEqual({
      genre: "horror",
    });
  });

  it("treats missing and empty values as 'all' and ignores unrelated keys", () => {
    expect(parseCaseListQuery({}).data).toEqual({});
    expect(parseCaseListQuery(new URLSearchParams("genre=&utm_source=x")).data).toEqual({});
  });

  it.each([
    ["unknown genre", { genre: "romance" }],
    ["unknown difficulty", { difficulty: "EASY" }],
    ["unknown sort", { sort: "newest" }],
    ["repeated key", { genre: ["crime", "horror"] }],
  ])("rejects %s", (_label, raw) => {
    expect(parseCaseListQuery(raw).success).toBe(false);
  });

  it("rejects repeated keys in URLSearchParams", () => {
    expect(
      parseCaseListQuery(new URLSearchParams("sort=easy-first&sort=short-first")).success,
    ).toBe(false);
  });
});

describe("sortCases", () => {
  const ids = (list: PublicCaseSummary[]) => list.map((c) => c.id);

  it("keeps stored order for recommended", () => {
    expect(ids(sortCases(CASES))).toEqual(["a", "b", "c", "d"]);
  });

  it("sorts by difficulty, then stored order", () => {
    expect(ids(sortCases(CASES, "easy-first"))).toEqual(["b", "d", "c", "a"]);
  });

  it("sorts by estimated minutes, then stored order", () => {
    expect(ids(sortCases(CASES, "short-first"))).toEqual(["c", "d", "b", "a"]);
  });

  it("does not mutate the input", () => {
    sortCases(CASES, "short-first");
    expect(ids(CASES)).toEqual(["a", "b", "c", "d"]);
  });
});

describe("caseListHref", () => {
  it("drops defaults so the base URL stays canonical", () => {
    expect(caseListHref({}, { sort: "recommended" })).toBe("/cases");
    expect(caseListHref({ genre: "crime" }, { genre: undefined })).toBe("/cases");
  });

  it("keeps the other filters when one changes", () => {
    expect(caseListHref({ genre: "crime", sort: "easy-first" }, { difficulty: "hard" })).toBe(
      "/cases?genre=crime&difficulty=hard&sort=easy-first",
    );
  });
});
