import "server-only";

import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";

import { AiError } from "@/server/ai/ai-error";
import { toAiError, toAiUsage, type AnthropicOptions } from "@/server/ai/anthropic-client";
import {
  GraderOutputSchema,
  type AnswerGrader,
  type GradeInput,
  type GradeResponse,
} from "@/server/ai/grader";
import {
  buildAnswerMessage,
  buildGradingData,
  GRADER_SYSTEM_PROMPT,
} from "@/server/ai/grader-prompt";

/** 시도당 제한 시간. 재시도 포함 최악의 시간이 예약 lease(SUBMIT_LEASE_MS)보다 짧아야 한다. */
export const GRADER_TIMEOUT_MS = 45_000;
export const GRADER_MAX_RETRIES = 1;

export function createAnthropicGrader(options: AnthropicOptions): AnswerGrader {
  const client = new Anthropic({
    apiKey: options.apiKey,
    timeout: options.timeout ?? GRADER_TIMEOUT_MS,
    maxRetries: options.maxRetries ?? GRADER_MAX_RETRIES,
    fetch: options.fetch,
  });

  return {
    model: options.model,
    async grade({ solution, criteria, answer }: GradeInput): Promise<GradeResponse> {
      try {
        const response = await client.beta.messages.parse({
          model: options.model,
          // 사고(thinking)도 이 한도를 쓴다. 기준마다 근거 한 문장이 들어갈 여유를 둔다.
          max_tokens: 4096,
          // 정확도가 우선이라 판정과 달리 낮추지 않는다(ADR-008).
          output_config: { effort: "high", format: zodOutputFormat(GraderOutputSchema) },
          // 안전 분류기가 거절하면 서버가 대체 모델로 재시도한다.
          betas: ["server-side-fallback-2026-07-01"],
          fallbacks: "default",
          system: [
            { type: "text", text: GRADER_SYSTEM_PROMPT },
            { type: "text", text: buildGradingData({ solution, criteria }) },
          ],
          messages: [{ role: "user", content: buildAnswerMessage(answer) }],
        });
        if (response.stop_reason === "refusal") throw new AiError("refused");
        const parsed = GraderOutputSchema.safeParse(response.parsed_output);
        if (!parsed.success) throw new AiError("invalid-output");
        return { output: parsed.data, usage: toAiUsage(response.usage) };
      } catch (error) {
        throw toAiError(error);
      }
    },
  };
}
