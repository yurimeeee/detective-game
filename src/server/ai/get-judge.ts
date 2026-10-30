import "server-only";

import { createAnthropicJudge } from "@/server/ai/anthropic-judge";
import type { QuestionJudge } from "@/server/ai/judge";
import { mockJudge } from "@/server/ai/mock-judge";
import { parseAiEnv } from "@/server/env";

let cached: QuestionJudge | undefined;

/** 환경에 맞는 판정기. 잘못된 설정이면 예약 전에 실패하도록 호출부 맨 앞에서 부른다. */
export function getQuestionJudge(): QuestionJudge {
  if (cached) return cached;
  const env = parseAiEnv(process.env);
  cached =
    env.provider === "anthropic"
      ? createAnthropicJudge({ apiKey: env.apiKey!, model: env.judgeModel })
      : mockJudge;
  return cached;
}
