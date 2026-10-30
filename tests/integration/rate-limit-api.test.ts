import type { Firestore } from "firebase-admin/firestore";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { POST as ask } from "@/app/api/sessions/[sessionId]/questions/route";
import { PUT as saveNote } from "@/app/api/sessions/[sessionId]/notes/route";
import { POST as submit } from "@/app/api/sessions/[sessionId]/submit/route";
import { POST as startSession } from "@/app/api/sessions/route";
import { AiError } from "@/server/ai/ai-error";
import type { GradeInput, GradeResponse } from "@/server/ai/grader";
import type { JudgeInput, JudgeResponse } from "@/server/ai/judge";
import { mockGrader } from "@/server/ai/mock-grader";
import { getAdminDb } from "@/server/firebase-admin";
import {
  consumeAiBudget,
  consumeQuotas,
  DAY_MS,
  MINUTE_MS,
  quotaDocId,
  REQUEST_LIMITS,
  USER_DAILY_AI_LIMITS,
} from "@/server/repos/rate-limit-repo";

import { FIXTURE_CASE_DOC, fixtureSecret } from "../fixtures/cases";
import { clearFirestore, signUpAnonymous } from "./helpers";

const { gradeFn, judgeFn } = vi.hoisted(() => ({
  gradeFn: vi.fn<(input: GradeInput) => Promise<GradeResponse>>(),
  judgeFn: vi.fn<(input: JudgeInput) => Promise<JudgeResponse>>(),
}));
vi.mock("@/server/ai/get-grader", () => ({
  getAnswerGrader: () => ({ model: "test", grade: gradeFn }),
}));
vi.mock("@/server/ai/get-judge", () => ({
  getQuestionJudge: () => ({ model: "test", judge: judgeFn }),
}));

const db = () => getAdminDb();
const USAGE = { inputTokens: 1, outputTokens: 1, cacheReadTokens: 0, cacheWriteTokens: 0 };
let seq = 0;
const newRequestId = () => `req-${Date.now()}-${++seq}`;
const counter = async (key: string, windowMs: number, now = new Date()) =>
  (
    await db()
      .doc(`rateLimits/${quotaDocId(key, windowMs, now)}`)
      .get()
  ).data()?.count;

/** 테스트 도중 윈도우가 바뀌어도 결과가 같도록 현재와 다음 윈도우를 함께 채운다. */
async function fill(key: string, windowMs: number, count: number) {
  const now = Date.now();
  for (const at of [now, now + windowMs]) {
    await db()
      .doc(`rateLimits/${quotaDocId(key, windowMs, new Date(at))}`)
      .set({ count, expiresAt: new Date(at + 2 * windowMs) });
  }
}

const route = (sessionId: string) => ({ params: Promise.resolve({ sessionId }) });

function postQuestion(token: string, sessionId: string, question: string, requestId: string) {
  return ask(
    new Request(`http://localhost/api/sessions/${sessionId}/questions`, {
      method: "POST",
      headers: { authorization: `Bearer ${token}` },
      body: JSON.stringify({ question, requestId }),
    }),
    route(sessionId),
  );
}

function postSubmit(token: string, sessionId: string, answer: string, requestId: string) {
  return submit(
    new Request(`http://localhost/api/sessions/${sessionId}/submit`, {
      method: "POST",
      headers: { authorization: `Bearer ${token}` },
      body: JSON.stringify({ answer, requestId }),
    }),
    route(sessionId),
  );
}

async function setup() {
  const user = await signUpAnonymous();
  const res = await startSession(
    new Request("http://localhost/api/sessions", {
      method: "POST",
      headers: { authorization: `Bearer ${user.idToken}` },
      body: JSON.stringify({ caseId: "case-a", requestId: newRequestId() }),
    }),
    {},
  );
  const { session } = (await res.json()) as { session: { id: string } };
  return { uid: user.uid, token: user.idToken, sessionId: session.id };
}

const sessionDoc = async (id: string) => (await db().doc(`gameSessions/${id}`).get()).data()!;

beforeEach(async () => {
  await clearFirestore();
  judgeFn.mockReset();
  judgeFn.mockResolvedValue({ output: { verdict: "YES", clueId: null }, usage: USAGE });
  gradeFn.mockReset();
  gradeFn.mockImplementation((input) => mockGrader.grade(input));
  await db().doc("cases/case-a").set(FIXTURE_CASE_DOC);
  await db()
    .doc("caseSecrets/case-a/versions/1")
    .set({ ...fixtureSecret("APPROVED"), caseId: "case-a" });
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "info").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe("consumeQuotas", () => {
  const at = new Date(Date.UTC(2026, 9, 31, 12, 0, 10));
  const quota = { key: "u1_test", limit: 2, windowMs: MINUTE_MS };

  it("counts up to the limit and then blocks with the time left in the window", async () => {
    expect(await consumeQuotas([quota], at)).toEqual({ ok: true, counts: [1] });
    expect(await consumeQuotas([quota], at)).toEqual({ ok: true, counts: [2] });
    expect(await consumeQuotas([quota], at)).toEqual({
      ok: false,
      blocked: quota,
      retryAfterSeconds: 50,
    });
    expect(await counter(quota.key, MINUTE_MS, at)).toBe(2);
  });

  it("starts over in the next window and sets an expiry after the window", async () => {
    await consumeQuotas([quota], at);
    await consumeQuotas([quota], at);
    const next = new Date(at.getTime() + MINUTE_MS);
    expect(await consumeQuotas([quota], next)).toEqual({ ok: true, counts: [1] });
    const doc = await db()
      .doc(`rateLimits/${quotaDocId(quota.key, MINUTE_MS, at)}`)
      .get();
    expect(doc.get("expiresAt").toDate().getTime()).toBeGreaterThan(next.getTime());
  });

  it("increments nothing when any one of the quotas is full", async () => {
    const full = { key: "global_test", limit: 1, windowMs: DAY_MS };
    await consumeQuotas([full], at);
    const result = await consumeQuotas([quota, full], at);
    expect(result).toMatchObject({ ok: false, blocked: full });
    expect(await counter(quota.key, MINUTE_MS, at)).toBeUndefined();
  });

  it("simultaneous requests never exceed the limit", async () => {
    const big = { key: "u1_burst", limit: 5, windowMs: MINUTE_MS };
    const results = await Promise.all(Array.from({ length: 12 }, () => consumeQuotas([big], at)));
    expect(results.filter((r) => r.ok)).toHaveLength(5);
    expect(await counter(big.key, MINUTE_MS, at)).toBe(5);
  });

  it("a corrupted counter fails the request instead of allowing it", async () => {
    await db()
      .doc(`rateLimits/${quotaDocId(quota.key, MINUTE_MS, at)}`)
      .set({ count: "many" });
    await expect(consumeQuotas([quota], at)).rejects.toThrow();
  });
});

describe("request rate limit", () => {
  it(`returns 429 with Retry-After after ${REQUEST_LIMITS.question} questions a minute`, async () => {
    const { uid, token, sessionId } = await setup();
    await fill(`${uid}_question`, MINUTE_MS, REQUEST_LIMITS.question);

    const res = await postQuestion(token, sessionId, "질문?", newRequestId());
    expect(res.status).toBe(429);
    expect(Number(res.headers.get("retry-after"))).toBeGreaterThan(0);
    expect(await res.json()).toMatchObject({ code: "RATE_LIMITED" });
    expect(judgeFn).not.toHaveBeenCalled();

    const session = await sessionDoc(sessionId);
    expect(session.inFlight).toBeUndefined();
    expect(session.questionCount).toBe(0);
  });

  it("one user's limit does not affect another user", async () => {
    const limited = await setup();
    const other = await setup();
    await fill(`${limited.uid}_question`, MINUTE_MS, REQUEST_LIMITS.question);
    const res = await postQuestion(other.token, other.sessionId, "질문?", newRequestId());
    expect(res.status).toBe(200);
  });

  it("invalid requests count too, and an unauthenticated one does not reach the limiter", async () => {
    const { uid, token, sessionId } = await setup();
    const res = await ask(
      new Request(`http://localhost/api/sessions/${sessionId}/questions`, {
        method: "POST",
        headers: { authorization: `Bearer ${token}` },
        body: "not json",
      }),
      route(sessionId),
    );
    expect(res.status).toBe(400);
    expect(await counter(`${uid}_question`, MINUTE_MS)).toBeGreaterThanOrEqual(1);

    const anonymous = await ask(
      new Request(`http://localhost/api/sessions/${sessionId}/questions`, {
        method: "POST",
        body: "{}",
      }),
      route(sessionId),
    );
    expect(anonymous.status).toBe(401);
    const docs = await db().collection("rateLimits").get();
    expect(docs.docs.every((d) => d.id.startsWith(uid))).toBe(true);
  });

  it("note saves have their own larger limit and don't use up questions", async () => {
    const { uid, token, sessionId } = await setup();
    await fill(`${uid}_note`, MINUTE_MS, REQUEST_LIMITS.note);
    const res = await saveNote(
      new Request(`http://localhost/api/sessions/${sessionId}/notes`, {
        method: "PUT",
        headers: { authorization: `Bearer ${token}` },
        body: JSON.stringify({ body: "메모" }),
      }),
      route(sessionId),
    );
    expect(res.status).toBe(429);
    expect((await postQuestion(token, sessionId, "질문?", newRequestId())).status).toBe(200);
  });

  it("session starts are limited", async () => {
    const { uid, token } = await setup();
    await fill(`${uid}_session`, MINUTE_MS, REQUEST_LIMITS.session);
    const res = await startSession(
      new Request("http://localhost/api/sessions", {
        method: "POST",
        headers: { authorization: `Bearer ${token}` },
        body: JSON.stringify({ caseId: "case-a", requestId: newRequestId() }),
      }),
      {},
    );
    expect(res.status).toBe(429);
  });
});

describe("daily AI budget", () => {
  const FULL = {
    judge: { user: USER_DAILY_AI_LIMITS.judge, global: 2000 },
    grade: { user: USER_DAILY_AI_LIMITS.grade, global: 200 },
  };

  it("counts one real judge call per user and globally", async () => {
    const { uid, token, sessionId } = await setup();
    await postQuestion(token, sessionId, "질문?", newRequestId());
    expect(await counter(`${uid}_ai-judge`, DAY_MS)).toBe(1);
    expect(await counter("global_ai-judge", DAY_MS)).toBe(1);
  });

  it("a stored response is replayed free, even with the budget full", async () => {
    const { uid, token, sessionId } = await setup();
    const requestId = newRequestId();
    const first = await (await postQuestion(token, sessionId, "질문?", requestId)).json();
    await fill(`${uid}_ai-judge`, DAY_MS, FULL.judge.user);

    const replay = await postQuestion(token, sessionId, "질문?", requestId);
    expect(replay.status).toBe(200);
    expect(await replay.json()).toEqual(first);
    expect(judgeFn).toHaveBeenCalledTimes(1);
  });

  it("a request that loses the lease spends no budget", async () => {
    const { uid, token, sessionId } = await setup();
    await db()
      .doc(`gameSessions/${sessionId}`)
      .update({
        inFlight: {
          requestId: "other-request-1",
          kind: "question",
          expiresAt: new Date(Date.now() + 60_000),
        },
      });
    const res = await postQuestion(token, sessionId, "질문?", newRequestId());
    expect(res.status).toBe(409);
    expect(await counter(`${uid}_ai-judge`, DAY_MS)).toBeUndefined();
  });

  it("a call that may have cost money stays counted", async () => {
    const { uid, token, sessionId } = await setup();
    judgeFn.mockRejectedValueOnce(new AiError("timeout"));
    const requestId = newRequestId();
    expect((await postQuestion(token, sessionId, "질문?", requestId)).status).toBe(503);
    expect(await counter(`${uid}_ai-judge`, DAY_MS)).toBe(1);
    expect((await postQuestion(token, sessionId, "질문?", requestId)).status).toBe(200);
    expect(await counter(`${uid}_ai-judge`, DAY_MS)).toBe(2);
  });

  it.each([
    ["a bad API key", new AiError("config", "auth", true)],
    ["an upstream error response", new AiError("upstream", "status 529", true)],
  ])("%s refunds the budget, so an outage cannot burn the day", async (_name, failure) => {
    const { uid, token, sessionId } = await setup();
    judgeFn.mockRejectedValueOnce(failure);
    expect((await postQuestion(token, sessionId, "질문?", newRequestId())).status).toBe(503);
    expect(await counter(`${uid}_ai-judge`, DAY_MS)).toBe(0);
    expect(await counter("global_ai-judge", DAY_MS)).toBe(0);
  });

  it("an unbilled grading failure refunds too", async () => {
    const { uid, token, sessionId } = await setup();
    gradeFn.mockRejectedValueOnce(new AiError("upstream", "status 500", true));
    expect((await postSubmit(token, sessionId, "R1", newRequestId())).status).toBe(503);
    expect(await counter(`${uid}_ai-grade`, DAY_MS)).toBe(0);
  });

  it("a failed budget transaction is 503 with a retry message, not a generic 500", async () => {
    const aborted = Object.assign(new Error("too much contention"), { code: 10 });
    const contended = {
      collection: () => ({ doc: () => ({}) }),
      runTransaction: () => Promise.reject(aborted),
    } as unknown as Firestore;
    await expect(consumeAiBudget("u1", "judge", new Date(), contended, 5)).rejects.toMatchObject({
      code: "UNAVAILABLE",
      message: expect.stringContaining("다시 시도"),
    });
  });

  it("the user budget blocks with 429, no call, no charge, and frees the lease", async () => {
    const { uid, token, sessionId } = await setup();
    await fill(`${uid}_ai-judge`, DAY_MS, FULL.judge.user);

    const requestId = newRequestId();
    const res = await postQuestion(token, sessionId, "질문?", requestId);
    expect(res.status).toBe(429);
    expect((await res.json()).message).toContain("오전 9시");
    expect(judgeFn).not.toHaveBeenCalled();

    const session = await sessionDoc(sessionId);
    expect(session.inFlight).toBeUndefined();
    expect(session.questionCount).toBe(0);
    expect(await counter("global_ai-judge", DAY_MS)).toBeUndefined();

    // 다음 날 같은 요청을 다시 보낼 수 있다.
    await db().recursiveDelete(db().collection("rateLimits"));
    expect((await postQuestion(token, sessionId, "질문?", requestId)).status).toBe(200);
  });

  it("the global budget blocks every user with 503 and says nothing was charged", async () => {
    const { token, sessionId } = await setup();
    await fill("global_ai-judge", DAY_MS, FULL.judge.global);

    const res = await postQuestion(token, sessionId, "질문?", newRequestId());
    expect(res.status).toBe(503);
    expect(Number(res.headers.get("retry-after"))).toBeGreaterThan(0);
    expect((await res.json()).message).toContain("차감되지 않았");
    expect(judgeFn).not.toHaveBeenCalled();
    expect((await sessionDoc(sessionId)).inFlight).toBeUndefined();
    expect(console.error).toHaveBeenCalled();
  });

  it("AI_DAILY_JUDGE_LIMIT=0 stops all judging", async () => {
    vi.stubEnv("AI_DAILY_JUDGE_LIMIT", "0");
    const { token, sessionId } = await setup();
    expect((await postQuestion(token, sessionId, "질문?", newRequestId())).status).toBe(503);
    expect(judgeFn).not.toHaveBeenCalled();
  });

  it("grading has its own budget, and a blocked submit does not use an attempt", async () => {
    const { uid, token, sessionId } = await setup();
    await fill(`${uid}_ai-grade`, DAY_MS, FULL.grade.user);

    const res = await postSubmit(token, sessionId, "R1 R2 진상입니다", newRequestId());
    expect(res.status).toBe(429);
    expect(gradeFn).not.toHaveBeenCalled();
    const session = await sessionDoc(sessionId);
    expect(session.attemptCount).toBe(0);
    expect(session.inFlight).toBeUndefined();
    expect((await postQuestion(token, sessionId, "질문?", newRequestId())).status).toBe(200);
  });

  it("the global grading budget blocks submit with 503", async () => {
    const { token, sessionId } = await setup();
    await fill("global_ai-grade", DAY_MS, FULL.grade.global);
    const res = await postSubmit(token, sessionId, "R1 R2 진상입니다", newRequestId());
    expect(res.status).toBe(503);
    expect((await sessionDoc(sessionId)).attemptCount).toBe(0);
  });

  it("warns once at 80% of the global budget", async () => {
    const at = new Date(Date.UTC(2026, 9, 31, 12));
    const warn = vi.mocked(console.warn);
    for (let i = 0; i < 5; i++) await consumeAiBudget(`u${i}`, "judge", at, db(), 5);
    const warnings = warn.mock.calls.flat().filter((m) => String(m).includes("[budget]"));
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toContain("used=4 limit=5");
  });
});
