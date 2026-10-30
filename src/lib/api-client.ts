import type { z } from "zod";

/** 서버 오류 응답({code,message,requestId})을 담는 클라이언트 오류. message는 사용자에게 보여도 안전하다. */
export class ClientApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly requestId?: string,
    /** 서버가 Retry-After로 알려 준 대기 시간. */
    readonly retryAfterSeconds?: number,
  ) {
    super(message);
    this.name = "ClientApiError";
  }
}

const FALLBACK_MESSAGE = "일시적인 오류가 발생했습니다. 다시 시도해 주세요.";

export function isNotFound(error: unknown): boolean {
  return error instanceof ClientApiError && error.status === 404;
}

/** 오류를 화면에 보여 줄 문구로 바꾼다. 네트워크·예상치 못한 오류는 원문을 노출하지 않는다. */
export function apiErrorMessage(error: unknown): string {
  if (error instanceof ClientApiError) return error.message;
  if (error instanceof TypeError) return "네트워크 연결을 확인한 뒤 다시 시도해 주세요.";
  return FALLBACK_MESSAGE;
}

/** 요청을 보내고 성공 응답을 스키마로 검증한다. 실패 응답은 ClientApiError로 던진다. */
export async function requestJson<T extends z.ZodType>(
  send: () => Promise<Response>,
  schema: T,
): Promise<z.infer<T>> {
  const response = await send();
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const err = (body ?? {}) as { code?: string; message?: string; requestId?: string };
    throw new ClientApiError(
      response.status,
      err.code ?? "INTERNAL",
      err.message ?? FALLBACK_MESSAGE,
      err.requestId,
      Number(response.headers.get("retry-after")) || undefined,
    );
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) throw new ClientApiError(response.status, "INTERNAL", FALLBACK_MESSAGE);
  return parsed.data;
}

/** 멱등 요청 ID(서버 RequestIdSchema: 8~64자 URL 안전 문자). */
export function newRequestId(): string {
  return crypto.randomUUID();
}
