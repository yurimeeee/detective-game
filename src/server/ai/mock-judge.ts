import "server-only";

import type { JudgeInput, JudgeResponse, QuestionJudge } from "@/server/ai/judge";

const normalize = (text: string) => text.replace(/[\s?？.!,]/g, "").toLowerCase();

/**
 * 개발·테스트용 판정기. 네트워크·비용 없음. 질문 예제와 표현이 같으면 그 판정을, 아니면 UNKNOWN을 돌려준다.
 * 의미 해석을 하지 않으므로 동의어·부정 질문 품질은 이것으로 검증할 수 없다.
 */
export const mockJudge: QuestionJudge = {
  model: "mock",
  async judge({ caseData, question }: JudgeInput): Promise<JudgeResponse> {
    const target = normalize(question);
    const match = caseData.qaExamples.find((qa) => normalize(qa.question) === target);
    return {
      output: { verdict: match?.verdict ?? "UNKNOWN", clueId: match?.clueId ?? null },
      usage: { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 },
    };
  },
};
