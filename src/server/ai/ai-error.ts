import "server-only";

export type AiFailure = "timeout" | "upstream" | "refused" | "invalid-output" | "config";

/** AI 호출 실패. message에는 사용자 입력·사건 내용을 넣지 않는다(로그에 남는다). */
export class AiError extends Error {
  constructor(
    readonly failure: AiFailure,
    message: string = failure,
  ) {
    super(message);
    this.name = "AiError";
  }
}

export type AiUsage = {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
};
