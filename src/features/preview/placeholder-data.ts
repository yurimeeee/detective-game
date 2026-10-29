import type { PublicCaseSummary } from "@/shared/case";
import type { Verdict } from "@/shared/game";

/**
 * STEP 02 화면 골격 미리보기용 가짜 공개 데이터.
 * 실제 사건이 아니며 비공개 필드를 포함하지 않는다. STEP 06~07에서 API 데이터로 교체 후 삭제한다.
 */
export const PREVIEW_CASES: PublicCaseSummary[] = [
  {
    id: "preview-1",
    title: "미리보기 사건 A",
    intro: "화면 배치를 확인하기 위한 예시 문장입니다. 실제 사건 내용은 검수 후 등록됩니다.",
    genre: "mystery",
    difficulty: "easy",
    estimatedMinutes: 15,
  },
  {
    id: "preview-2",
    title: "미리보기 사건 B — 제목이 길어질 때 줄바꿈을 확인하기 위한 예시",
    intro:
      "긴 도입문이 카드 안에서 어떻게 잘리는지 확인하기 위한 예시 문장입니다. 실제 사건 내용은 사람이 검수한 뒤에만 공개됩니다. 이 문장은 길이를 늘리기 위해 반복됩니다.",
    genre: "crime",
    difficulty: "medium",
    estimatedMinutes: 25,
  },
  {
    id: "preview-3",
    title: "미리보기 사건 C",
    intro: "어려움 난이도 카드 예시입니다.",
    genre: "everyday",
    difficulty: "hard",
    estimatedMinutes: 40,
  },
];

export function findPreviewCase(id: string): PublicCaseSummary | undefined {
  return PREVIEW_CASES.find((c) => c.id === id);
}

export const PREVIEW_MESSAGES: {
  id: string;
  question: string;
  verdict: Verdict;
  message: string;
}[] = [
  {
    id: "q1",
    question: "예시 질문입니다. 이것은 사실인가요?",
    verdict: "YES",
    message: "예, 그렇습니다.",
  },
  { id: "q2", question: "예시 질문 두 번째입니다.", verdict: "NO", message: "아니오." },
  {
    id: "q3",
    question: "날씨와 관련이 있나요?",
    verdict: "IRRELEVANT",
    message: "사건과 관계없습니다.",
  },
  {
    id: "q4",
    question: "그 사람이 그걸 했나요?",
    verdict: "CLARIFY",
    message: "누구를 말씀하시는지 구체적으로 질문해 주세요.",
  },
];
