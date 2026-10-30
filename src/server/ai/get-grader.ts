import "server-only";

import { createAnthropicGrader } from "@/server/ai/anthropic-grader";
import type { AnswerGrader } from "@/server/ai/grader";
import { mockGrader } from "@/server/ai/mock-grader";
import { parseAiEnv } from "@/server/env";

let cached: AnswerGrader | undefined;

/** 환경에 맞는 채점기. 잘못된 설정이면 예약 전에 실패하도록 호출부 맨 앞에서 부른다. */
export function getAnswerGrader(): AnswerGrader {
  if (cached) return cached;
  const env = parseAiEnv(process.env);
  cached =
    env.provider === "anthropic"
      ? createAnthropicGrader({ apiKey: env.apiKey!, model: env.graderModel })
      : mockGrader;
  return cached;
}
