// 테스트 전용 가짜 사건. 실제 콘텐츠가 아니며 시드/공개 대상이 아니다.
export const FIXTURE_CASE_DOC = {
  title: "테스트 사건",
  intro: "테스트용 도입문입니다.",
  genre: "mystery",
  difficulty: "easy",
  estimatedMinutes: 10,
  keywordCount: 1,
  published: true,
  sortOrder: 1,
  contentVersion: 1,
} as const;

export function fixtureSecret(status: "DRAFT" | "REVISE" | "APPROVED" | "REJECTED" = "APPROVED") {
  return {
    caseId: "test-case",
    contentVersion: 1,
    solution: "SECRET_SOLUTION_TEXT",
    facts: [
      { id: "F1", statement: "사실 1" },
      { id: "F2", statement: "사실 2" },
    ],
    characters: [{ name: "A", description: "인물 A" }],
    timeline: [{ time: "21:00", event: "사건 발생" }],
    keyClues: [{ id: "C1", description: "핵심 단서" }],
    hints: ["힌트 1", "힌트 2", "힌트 3"],
    qaExamples: [{ question: "질문?", verdict: "YES", rationale: "F1", clueId: "C1" }],
    scoringRubric: [
      { id: "R1", description: "핵심 원인", points: 60, required: true },
      { id: "R2", description: "동기", points: 30, required: false },
      { id: "R3", description: "방법", points: 10, required: false },
    ],
    validation: { status, issues: [] },
  };
}
