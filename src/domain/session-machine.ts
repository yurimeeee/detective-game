import { fail, ok, type Result } from "@/domain/result";
import {
  HINT_LEVELS,
  hintsUnlockedBy,
  isTerminalStatus,
  QUESTION_LIMIT,
  SESSION_EXPIRY_MS,
  type SessionStatus,
  SUBMIT_ATTEMPT_LIMIT,
} from "@/shared/game";

/**
 * 세션 상태 전이(ADR-004). 순수 함수: 입력을 바꾸지 않고 새 상태를 반환한다.
 * 저장·동시성 제어는 저장소 계층이 담당하고, 여기서는 규칙만 판정한다.
 */
export type SessionState = {
  status: SessionStatus;
  questionCount: number;
  hintLevel: number;
  earlyHintCount: number;
  attemptCount: number;
  score?: number;
  lastActivityAt: Date;
  completedAt?: Date;
};

const ALLOWED: Record<SessionStatus, readonly SessionStatus[]> = {
  IN_PROGRESS: ["SOLVED", "FAILED", "GAVE_UP", "EXPIRED"],
  SOLVED: [],
  FAILED: [],
  GAVE_UP: [],
  EXPIRED: [],
};

export function canTransition(from: SessionStatus, to: SessionStatus): boolean {
  return ALLOWED[from].includes(to);
}

export function isExpired(state: SessionState, now: Date): boolean {
  return (
    state.status === "IN_PROGRESS" &&
    now.getTime() - state.lastActivityAt.getTime() >= SESSION_EXPIRY_MS
  );
}

/** 조회 시점에 만료를 반영한다(배치 없이 지연 전이). */
export function applyExpiry<S extends SessionState>(state: S, now: Date): S {
  if (!isExpired(state, now)) return state;
  return { ...state, status: "EXPIRED", completedAt: now };
}

function requireActive<S extends SessionState>(state: S, now: Date): Result<S> {
  const current = applyExpiry(state, now);
  return isTerminalStatus(current.status) ? fail("SESSION_TERMINAL") : ok(current);
}

/** 질문 가능 여부. 횟수 소진은 종료가 아니라 질문만 차단(ADR-004). */
export function checkCanAsk<S extends SessionState>(state: S, now: Date): Result<S> {
  const active = requireActive(state, now);
  if (!active.ok) return active;
  return active.value.questionCount >= QUESTION_LIMIT ? fail("QUESTION_LIMIT_REACHED") : active;
}

/** 판정이 확정된 질문만 카운트한다(ADR-006). 질문 수가 차면 다음 힌트가 무료로 열린다(ADR-025). */
export function applyQuestionAnswered<S extends SessionState>(state: S, now: Date): Result<S> {
  const allowed = checkCanAsk(state, now);
  if (!allowed.ok) return allowed;
  const questionCount = allowed.value.questionCount + 1;
  return ok({
    ...allowed.value,
    questionCount,
    hintLevel: Math.max(allowed.value.hintLevel, hintsUnlockedBy(questionCount)),
    lastActivityAt: now,
  });
}

/**
 * 힌트를 직접 연다. 1→2→3 순서로만 공개되고, 반환값의 hintLevel이 새로 공개된 단계다.
 * 직접 열 수 있는 단계는 언제나 자동 공개 전이므로 감점 대상으로 센다(ADR-025).
 */
export function applyHintRevealed<S extends SessionState>(state: S, now: Date): Result<S> {
  const active = requireActive(state, now);
  if (!active.ok) return active;
  if (active.value.hintLevel >= HINT_LEVELS) return fail("HINTS_EXHAUSTED");
  return ok({
    ...active.value,
    hintLevel: active.value.hintLevel + 1,
    earlyHintCount: active.value.earlyHintCount + 1,
    lastActivityAt: now,
  });
}

export function checkCanSubmit<S extends SessionState>(state: S, now: Date): Result<S> {
  const active = requireActive(state, now);
  if (!active.ok) return active;
  return active.value.attemptCount >= SUBMIT_ATTEMPT_LIMIT ? fail("ATTEMPTS_EXHAUSTED") : active;
}

/** 채점 결과 반영: 합격이면 SOLVED, 3번째 불합격이면 FAILED. 점수는 최고점을 유지한다. */
export function applyAttemptGraded<S extends SessionState>(
  state: S,
  grade: { score: number; passed: boolean },
  now: Date,
): Result<S> {
  const allowed = checkCanSubmit(state, now);
  if (!allowed.ok) return allowed;
  const attemptCount = allowed.value.attemptCount + 1;
  const score = Math.max(allowed.value.score ?? 0, grade.score);
  const status: SessionStatus = grade.passed
    ? "SOLVED"
    : attemptCount >= SUBMIT_ATTEMPT_LIMIT
      ? "FAILED"
      : "IN_PROGRESS";
  return ok({
    ...allowed.value,
    attemptCount,
    score,
    status,
    lastActivityAt: now,
    ...(isTerminalStatus(status) ? { completedAt: now } : {}),
  });
}

export function applyGiveUp<S extends SessionState>(state: S, now: Date): Result<S> {
  const active = requireActive(state, now);
  if (!active.ok) return active;
  return ok({ ...active.value, status: "GAVE_UP", lastActivityAt: now, completedAt: now });
}

/** 진상·결과는 종료 상태에서만 공개한다(불변조건 6). */
export function canRevealSolution(state: SessionState, now: Date): boolean {
  return isTerminalStatus(applyExpiry(state, now).status);
}
