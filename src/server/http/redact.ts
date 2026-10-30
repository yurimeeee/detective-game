import "server-only";

import { z } from "zod";

const PATTERNS: [RegExp, string][] = [
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(-----END [A-Z ]*PRIVATE KEY-----|$)/g, "[KEY]"],
  [/sk-ant-[A-Za-z0-9_-]+/g, "[KEY]"],
  [/Bearer\s+[A-Za-z0-9._~+/=-]+/gi, "Bearer [TOKEN]"],
  [/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+(\.[A-Za-z0-9_-]*)?/g, "[TOKEN]"],
  [/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "[EMAIL]"],
];

const MAX_STACK_FRAMES = 8;

/** 로그로 나가는 문자열에서 비밀·개인정보 형식을 지운다. 어떤 값이 섞였는지 미리 알 수 없는 오류 메시지용 안전망이다. */
export function redact(text: string): string {
  return PATTERNS.reduce((result, [pattern, mask]) => result.replace(pattern, mask), text);
}

/**
 * 알 수 없는 오류를 로그용 문자열로 바꾼다(불변조건 6). 메시지에는 사건 내용·플레이어 입력이 섞일 수 있고 형식으로는
 * 걸러 낼 수 없으므로 기본적으로 버린다. 인프라 오류(code가 있는 Firestore·Firebase 오류)의 메시지와 스키마 오류의
 * 필드 경로만 남기고, 나머지는 오류 이름과 호출 위치로 추적한다.
 */
export function describeError(error: unknown): string {
  if (!(error instanceof Error)) return "non-error thrown";
  const frames = (error.stack ?? "")
    .split("\n")
    .filter((line) => line.trimStart().startsWith("at "))
    .slice(0, MAX_STACK_FRAMES);
  const code = (error as { code?: unknown }).code;
  let head = error.name;
  if (error instanceof z.ZodError) {
    head += ` paths=${error.issues.map((i) => i.path.join(".") || "(root)").join(",")}`;
  } else if (typeof code === "number" || typeof code === "string") {
    head += ` code=${code}: ${error.message}`;
  }
  return redact([head, ...frames].join("\n"));
}
