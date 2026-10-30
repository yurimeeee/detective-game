import "server-only";

import type { z } from "zod";

import { ApiError } from "@/server/http/api-error";
import { describeError, redact } from "@/server/http/redact";

const REQUEST_ID_PATTERN = /^[A-Za-z0-9_-]{8,64}$/;

/** 요청 추적 ID. 클라이언트가 보낸 X-Request-Id가 형식에 맞으면 사용하고, 아니면 생성한다. */
export function getTraceId(request: Request): string {
  const header = request.headers.get("x-request-id");
  return header && REQUEST_ID_PATTERN.test(header) ? header : crypto.randomUUID();
}

export function errorResponse(error: unknown, requestId: string): Response {
  const apiError =
    error instanceof ApiError ? error : new ApiError("INTERNAL", undefined, "unhandled error");

  if (apiError.status >= 500) {
    // 원문 오류는 민감 값을 지운 뒤 서버 로그에만 남긴다. 응답에는 안전한 문구만 포함한다.
    console.error(
      `[api] ${requestId} ${apiError.code}`,
      error instanceof ApiError ? redact(apiError.reason ?? "") : describeError(error),
    );
  } else if (apiError.reason) {
    console.warn(`[api] ${requestId} ${apiError.code} ${redact(apiError.reason)}`);
  }

  return Response.json(
    { code: apiError.code, message: apiError.message, requestId },
    {
      status: apiError.status,
      headers: {
        "cache-control": "no-store",
        "x-request-id": requestId,
        ...(apiError.retryAfterSeconds === undefined
          ? {}
          : { "retry-after": String(apiError.retryAfterSeconds) }),
      },
    },
  );
}

type Handler<Ctx> = (request: Request, context: Ctx, requestId: string) => Promise<Response>;

/** Route Handler 공통 래퍼: 추적 ID, 일관된 오류 형식, 캐시 금지. */
export function withApi<Ctx>(handler: Handler<Ctx>) {
  return async (request: Request, context: Ctx): Promise<Response> => {
    const requestId = getTraceId(request);
    try {
      const response = await handler(request, context, requestId);
      response.headers.set("x-request-id", requestId);
      if (!response.headers.has("cache-control")) response.headers.set("cache-control", "no-store");
      return response;
    } catch (error) {
      if (request.signal.aborted) {
        // 사용자가 새로고침·이동해 연결을 끊은 경우. 서버 오류로 기록하지 않는다(응답은 전달되지 않음).
        console.warn(`[api] ${requestId} client aborted`);
        return new Response(null, { status: 499 });
      }
      return errorResponse(error, requestId);
    }
  };
}

const MAX_JSON_BYTES = 16 * 1024;

/** JSON 본문을 읽어 스키마로 검증한다. 형식 오류·크기 초과·스키마 위반은 모두 400. */
export async function readJsonBody<T extends z.ZodType>(
  request: Request,
  schema: T,
): Promise<z.infer<T>> {
  const text = await request.text();
  if (text.length > MAX_JSON_BYTES) {
    throw new ApiError("INVALID_ARGUMENT", undefined, "request body too large");
  }
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new ApiError("INVALID_ARGUMENT", undefined, "malformed JSON");
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    const paths = parsed.error.issues.map((i) => i.path.join(".") || "(root)").join(", ");
    throw new ApiError("INVALID_ARGUMENT", undefined, `invalid body: ${paths}`);
  }
  return parsed.data;
}
