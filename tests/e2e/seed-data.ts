// E2E 전용 가짜 사건. 실제 콘텐츠가 아니며 에뮬레이터에만 쓴다.
import { fixtureSecret } from "../fixtures/cases";

/** 응답·HTML 어디에도 나오면 안 되는 표식. */
export const E2E_SECRET_MARKER = "E2E_SECRET_MARKER_7f3a";
export const E2E_HIDDEN_TITLE = "E2E_HIDDEN_CASE_TITLE";

// 추천순(sortOrder)·쉬운 순·짧은 순이 모두 다르게 나오도록 값을 배치한다.
export const E2E_CASES = [
  {
    id: "e2e-alpha",
    title: "테스트 사건 알파",
    intro: "알파 사건의 도입문입니다. 화면 확인용 문장입니다.",
    genre: "mystery",
    difficulty: "hard",
    estimatedMinutes: 40,
    keywordCount: 1,
    sortOrder: 1,
  },
  {
    id: "e2e-beta",
    title: "테스트 사건 베타 — 제목이 길어질 때 카드와 상세 화면에서 줄바꿈되는지 확인하는 예시",
    intro:
      "베타 사건의 도입문입니다. 긴 도입문이 카드 안에서 세 줄로 잘리는지 확인하기 위해 문장을 길게 씁니다. 실제 사건 내용은 사람이 검수한 뒤에만 공개됩니다.",
    genre: "crime",
    difficulty: "easy",
    estimatedMinutes: 25,
    thumbnailUrl: "/case-images/funeral-envelope.jpg",
    keywordCount: 1,
    sortOrder: 2,
  },
  {
    id: "e2e-gamma",
    title: "테스트 사건 감마",
    intro: "감마 사건의 도입문입니다.",
    genre: "everyday",
    difficulty: "medium",
    estimatedMinutes: 10,
    keywordCount: 1,
    sortOrder: 3,
  },
] as const;

export const E2E_HIDDEN_ID = "e2e-hidden";

export function e2eDocuments() {
  const docs: { path: string; data: Record<string, unknown> }[] = [];
  for (const { id, ...rest } of E2E_CASES) {
    docs.push({
      path: `cases/${id}`,
      // 베타 문서에는 비공개 필드가 실수로 섞인 상황을 재현한다 — 공개 응답에서 빠져야 한다.
      data: {
        ...rest,
        published: true,
        contentVersion: 1,
        ...(id === "e2e-beta" ? { solution: E2E_SECRET_MARKER } : {}),
      },
    });
    docs.push({
      path: `caseSecrets/${id}/versions/1`,
      data: { ...fixtureSecret("APPROVED"), caseId: id, solution: E2E_SECRET_MARKER },
    });
  }
  docs.push({
    path: `cases/${E2E_HIDDEN_ID}`,
    data: {
      title: E2E_HIDDEN_TITLE,
      intro: "공개되면 안 되는 사건입니다.",
      genre: "mystery",
      difficulty: "easy",
      estimatedMinutes: 10,
      keywordCount: 1,
      published: false,
      sortOrder: 0,
      contentVersion: 1,
    },
  });
  docs.push({
    path: `caseSecrets/${E2E_HIDDEN_ID}/versions/1`,
    data: { ...fixtureSecret("DRAFT"), caseId: E2E_HIDDEN_ID, solution: E2E_SECRET_MARKER },
  });
  return docs;
}
