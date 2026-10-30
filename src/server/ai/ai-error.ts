import "server-only";

export type AiFailure = "timeout" | "upstream" | "refused" | "invalid-output" | "config";

/** AI 호출 실패. message에는 사용자 입력·사건 내용을 넣지 않는다(로그에 남는다). */
export class AiError extends Error {
  constructor(
    readonly failure: AiFailure,
    message: string = failure,
    /** API가 오류 응답을 돌려줘 과금되지 않은 호출. 타임아웃·잘못된 출력은 과금됐을 수 있어 false다. */
    readonly notBilled: boolean = false,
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
