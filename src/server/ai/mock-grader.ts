import "server-only";

import type { AnswerGrader, GradeInput, GradeResponse } from "@/server/ai/grader";

/**
 * 개발·테스트용 채점기. 네트워크·비용 없음. 답안에 기준 ID(예: R1)가 쓰여 있으면 충족으로 본다.
 * 의미를 해석하지 않으므로 채점 품질은 이것으로 검증할 수 없다.
 */
export const mockGrader: AnswerGrader = {
  model: "mock",
  async grade({ criteria, answer }: GradeInput): Promise<GradeResponse> {
    return {
      output: {
        criteria: criteria.map(({ id }) => {
          const met = new RegExp(`\\b${id}\\b`).test(answer);
          return {
            criterionId: id,
            met,
            rationale: met ? "mock: 기준 ID 있음" : "mock: 기준 ID 없음",
          };
        }),
      },
      usage: { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 },
    };
  },
};
