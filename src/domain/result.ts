export type DomainErrorCode =
  | "SESSION_TERMINAL"
  | "QUESTION_LIMIT_REACHED"
  | "HINTS_EXHAUSTED"
  | "ATTEMPTS_EXHAUSTED"
  | "INVALID_TRANSITION";

export type Result<T> = { ok: true; value: T } | { ok: false; error: DomainErrorCode };

export const ok = <T>(value: T): Result<T> => ({ ok: true, value });
export const fail = <T = never>(error: DomainErrorCode): Result<T> => ({ ok: false, error });
