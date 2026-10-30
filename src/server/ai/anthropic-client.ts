import "server-only";

import Anthropic from "@anthropic-ai/sdk";

import { AiError, type AiUsage } from "@/server/ai/ai-error";

export type AnthropicOptions = {
  apiKey: string;
  model: string;
  maxRetries?: number;
  timeout?: number;
  fetch?: typeof fetch;
};

export function toAiError(error: unknown): AiError {
  if (error instanceof AiError) return error;
  if (error instanceof Anthropic.APIConnectionTimeoutError) return new AiError("timeout");
  if (error instanceof Anthropic.AuthenticationError) return new AiError("config", "auth", true);
  if (error instanceof Anthropic.APIError) {
    return new AiError("upstream", `status ${error.status ?? "none"}`, error.status !== undefined);
  }
  // SDK의 구조화 출력 파싱 실패 등. 원문에 모델 출력이 있을 수 있어 메시지를 옮기지 않는다.
  return new AiError("invalid-output");
}

export function toAiUsage(usage: {
  input_tokens: number;
  output_tokens: number;
  cache_read_input_tokens?: number | null;
  cache_creation_input_tokens?: number | null;
}): AiUsage {
  return {
    inputTokens: usage.input_tokens,
    outputTokens: usage.output_tokens,
    cacheReadTokens: usage.cache_read_input_tokens ?? 0,
    cacheWriteTokens: usage.cache_creation_input_tokens ?? 0,
  };
}
