import "server-only";

import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";

import { AiError } from "@/server/ai/ai-error";
import { toAiError, toAiUsage, type AnthropicOptions } from "@/server/ai/anthropic-client";
import {
  JudgeModelOutputSchema,
  type JudgeInput,
  type JudgeResponse,
  type QuestionJudge,
} from "@/server/ai/judge";
import { buildCaseData, buildUserMessage, JUDGE_SYSTEM_PROMPT } from "@/server/ai/judge-prompt";

/** 시도당 제한 시간. 재시도 포함 최악의 시간이 예약 lease(QUESTION_LEASE_MS)보다 짧아야 한다. */
export const JUDGE_TIMEOUT_MS = 15_000;
export const JUDGE_MAX_RETRIES = 1;

export function createAnthropicJudge(options: AnthropicOptions): QuestionJudge {
  const client = new Anthropic({
    apiKey: options.apiKey,
    timeout: options.timeout ?? JUDGE_TIMEOUT_MS,
    maxRetries: options.maxRetries ?? JUDGE_MAX_RETRIES,
    fetch: options.fetch,
  });

  return {
    model: options.model,
    async judge({ caseData, history, question }: JudgeInput): Promise<JudgeResponse> {
      try {
        const response = await client.messages.parse({
          model: options.model,
          // 사고(thinking)도 이 한도를 쓰므로 짧은 JSON 출력보다 넉넉하게 둔다.
          max_tokens: 1024,
          // 이 모델은 temperature를 받지 않는다. 일관성은 구조화 출력과 지침으로 확보한다.
          output_config: { effort: "medium", format: zodOutputFormat(JudgeModelOutputSchema) },
          system: [
            { type: "text", text: JUDGE_SYSTEM_PROMPT },
            {
              type: "text",
              text: buildCaseData(caseData),
              cache_control: { type: "ephemeral" },
            },
          ],
          messages: [{ role: "user", content: buildUserMessage({ history, question }) }],
        });
        if (response.stop_reason === "refusal") throw new AiError("refused");
        const parsed = JudgeModelOutputSchema.safeParse(response.parsed_output);
        if (!parsed.success) throw new AiError("invalid-output");
        return {
          output: {
            verdict: parsed.data.verdict,
            clueId: parsed.data.clueId,
            statement: parsed.data.proposition,
          },
          usage: toAiUsage(response.usage),
        };
      } catch (error) {
        throw toAiError(error);
      }
    },
  };
}
