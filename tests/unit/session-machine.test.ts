import { describe, expect, it } from "vitest";

import {
  applyAttemptGraded,
  applyExpiry,
  applyGiveUp,
  applyHintRevealed,
  applyQuestionAnswered,
  canRevealSolution,
  canTransition,
  checkCanAsk,
  type SessionState,
} from "@/domain/session-machine";
import { finalScore, QUESTION_LIMIT, SESSION_EXPIRY_MS, SESSION_STATUSES } from "@/shared/game";

const T0 = new Date("2026-10-30T00:00:00Z");
const later = (ms: number) => new Date(T0.getTime() + ms);

const base = (overrides: Partial<SessionState> = {}): SessionState => ({
  status: "IN_PROGRESS",
  questionCount: 0,
  hintLevel: 0,
  earlyHintCount: 0,
  attemptCount: 0,
  lastActivityAt: T0,
  ...overrides,
});

function unwrap<T>(r: { ok: true; value: T } | { ok: false; error: string }): T {
  if (!r.ok) throw new Error(`expected ok, got ${r.error}`);
  return r.value;
}

describe("transition table", () => {
  it("only IN_PROGRESS can move, and only to terminal states", () => {
    for (const from of SESSION_STATUSES) {
      for (const to of SESSION_STATUSES) {
        const expected = from === "IN_PROGRESS" && to !== "IN_PROGRESS";
        expect(canTransition(from, to), `${from}→${to}`).toBe(expected);
      }
    }
  });
});

describe("questions", () => {
  it("increments count and activity time", () => {
    const next = unwrap(applyQuestionAnswered(base({ questionCount: 3 }), later(1000)));
    expect(next.questionCount).toBe(4);
    expect(next.lastActivityAt).toEqual(later(1000));
  });

  it("opens the next hint for free at 10, 20 and 30 questions", () => {
    const at = (questionCount: number, hintLevel = 0) =>
      unwrap(applyQuestionAnswered(base({ questionCount, hintLevel }), T0));
    expect(at(8)).toMatchObject({ questionCount: 9, hintLevel: 0, earlyHintCount: 0 });
    expect(at(9)).toMatchObject({ questionCount: 10, hintLevel: 1, earlyHintCount: 0 });
    expect(at(19, 1).hintLevel).toBe(2);
    expect(at(29, 2).hintLevel).toBe(3);
    expect(at(34, 3).hintLevel).toBe(3);
  });

  it("never lowers a hint level that was opened early", () => {
    const next = unwrap(applyQuestionAnswered(base({ questionCount: 9, hintLevel: 3 }), T0));
    expect(next.hintLevel).toBe(3);
  });

  it("counts a hint opened by hand as early", () => {
    expect(unwrap(applyHintRevealed(base(), T0))).toMatchObject({
      hintLevel: 1,
      earlyHintCount: 1,
    });
  });

  it("final score subtracts 10 per early hint and stops at 0", () => {
    expect(finalScore(90, 0)).toBe(90);
    expect(finalScore(90, 2)).toBe(70);
    expect(finalScore(20, 3)).toBe(0);
  });

  it("blocks the question after the limit without ending the session", () => {
    const full = base({ questionCount: QUESTION_LIMIT });
    expect(applyQuestionAnswered(full, T0)).toEqual({ ok: false, error: "QUESTION_LIMIT_REACHED" });
    expect(unwrap(applyHintRevealed(full, T0)).status).toBe("IN_PROGRESS");
    expect(unwrap(applyGiveUp(full, T0)).status).toBe("GAVE_UP");
  });

  it("does not mutate the input", () => {
    const state = base();
    applyQuestionAnswered(state, T0);
    expect(state.questionCount).toBe(0);
  });
});

describe("hints", () => {
  it("reveals 1 → 2 → 3 then stops", () => {
    let s = base();
    for (const level of [1, 2, 3]) {
      s = unwrap(applyHintRevealed(s, T0));
      expect(s.hintLevel).toBe(level);
    }
    expect(applyHintRevealed(s, T0)).toEqual({ ok: false, error: "HINTS_EXHAUSTED" });
  });
});

describe("attempts", () => {
  it("passing grade solves the session", () => {
    const s = unwrap(applyAttemptGraded(base(), { score: 85, passed: true }, T0));
    expect(s).toMatchObject({ status: "SOLVED", attemptCount: 1, score: 85, completedAt: T0 });
  });

  it("third failure ends in FAILED and keeps the best score", () => {
    let s = unwrap(applyAttemptGraded(base(), { score: 50, passed: false }, T0));
    expect(s.status).toBe("IN_PROGRESS");
    s = unwrap(applyAttemptGraded(s, { score: 70, passed: false }, T0));
    expect(s.status).toBe("IN_PROGRESS");
    s = unwrap(applyAttemptGraded(s, { score: 40, passed: false }, T0));
    expect(s).toMatchObject({ status: "FAILED", attemptCount: 3, score: 70, completedAt: T0 });
    expect(applyAttemptGraded(s, { score: 90, passed: true }, T0)).toEqual({
      ok: false,
      error: "SESSION_TERMINAL",
    });
  });

  it("high score without required criteria does not pass (passed flag from scoring)", () => {
    const s = unwrap(applyAttemptGraded(base(), { score: 90, passed: false }, T0));
    expect(s.status).toBe("IN_PROGRESS");
  });
});

describe("terminal states", () => {
  it.each(["SOLVED", "FAILED", "GAVE_UP", "EXPIRED"] as const)(
    "%s rejects every action",
    (status) => {
      const s = base({ status });
      expect(applyQuestionAnswered(s, T0)).toEqual({ ok: false, error: "SESSION_TERMINAL" });
      expect(applyHintRevealed(s, T0)).toEqual({ ok: false, error: "SESSION_TERMINAL" });
      expect(applyAttemptGraded(s, { score: 100, passed: true }, T0)).toEqual({
        ok: false,
        error: "SESSION_TERMINAL",
      });
      expect(applyGiveUp(s, T0)).toEqual({ ok: false, error: "SESSION_TERMINAL" });
      expect(canRevealSolution(s, T0)).toBe(true);
    },
  );

  it("does not reveal the solution while in progress", () => {
    expect(canRevealSolution(base(), T0)).toBe(false);
  });
});

describe("expiry", () => {
  it("expires exactly 7 days after last activity", () => {
    expect(applyExpiry(base(), later(SESSION_EXPIRY_MS - 1)).status).toBe("IN_PROGRESS");
    const expired = applyExpiry(base(), later(SESSION_EXPIRY_MS));
    expect(expired).toMatchObject({ status: "EXPIRED", completedAt: later(SESSION_EXPIRY_MS) });
  });

  it("expired sessions cannot be acted on and reveal the solution", () => {
    const now = later(SESSION_EXPIRY_MS + 1);
    expect(checkCanAsk(base(), now)).toEqual({ ok: false, error: "SESSION_TERMINAL" });
    expect(canRevealSolution(base(), now)).toBe(true);
  });

  it("does not change terminal sessions", () => {
    const solved = base({ status: "SOLVED" });
    expect(applyExpiry(solved, later(SESSION_EXPIRY_MS * 2))).toBe(solved);
  });
});
