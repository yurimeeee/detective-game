/** 질문 판정 결과. 서버가 확정한 값만 클라이언트에 전달된다. */
export const VERDICTS = ["YES", "NO", "IRRELEVANT", "CLARIFY", "UNKNOWN"] as const;
export type Verdict = (typeof VERDICTS)[number];

export const VERDICT_LABELS: Record<Verdict, string> = {
  YES: "예",
  NO: "아니오",
  IRRELEVANT: "관계없음",
  CLARIFY: "다시 질문",
  UNKNOWN: "알 수 없음",
};

export const QUESTION_MAX_LENGTH = 200;
export const QUESTION_LIMIT = 40;
export const HINT_LEVELS = 3;
export const SUBMIT_ATTEMPT_LIMIT = 3;
