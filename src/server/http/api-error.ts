import "server-only";

/** API_SPEC 오류 응답 형식: { code, message, requestId } */
export const API_ERROR_STATUS = {
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  INVALID_ARGUMENT: 400,
  CONFLICT: 409,
  RATE_LIMITED: 429,
  INTERNAL: 500,
  UNAVAILABLE: 503,
} as const;

export type ApiErrorCode = keyof typeof API_ERROR_STATUS;

const DEFAULT_MESSAGES: Record<ApiErrorCode, string> = {
  UNAUTHENTICATED: "로그인이 필요합니다.",
  FORBIDDEN: "접근 권한이 없습니다.",
  NOT_FOUND: "요청한 항목을 찾을 수 없습니다.",
  INVALID_ARGUMENT: "요청 형식이 올바르지 않습니다.",
  CONFLICT: "다른 요청이 처리 중입니다. 잠시 후 다시 시도해 주세요.",
  RATE_LIMITED: "요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.",
  INTERNAL: "일시적인 오류가 발생했습니다.",
  UNAVAILABLE: "서비스를 일시적으로 사용할 수 없습니다.",
};

export class ApiError extends Error {
  readonly status: number;
  /** 있으면 Retry-After 헤더로 내려간다. */
  readonly retryAfterSeconds?: number;

  constructor(
    readonly code: ApiErrorCode,
    /** 사용자에게 보여도 안전한 문구만. 내부 원인은 `reason`에 둔다. */
    message: string = DEFAULT_MESSAGES[code],
    /** 로그 전용 내부 사유(토큰·비밀 값 포함 금지). 응답에는 포함되지 않는다. */
    readonly reason?: string,
    options: { retryAfterSeconds?: number } = {},
  ) {
    super(message);
    this.name = "ApiError";
    this.status = API_ERROR_STATUS[code];
    this.retryAfterSeconds = options.retryAfterSeconds;
  }
}
