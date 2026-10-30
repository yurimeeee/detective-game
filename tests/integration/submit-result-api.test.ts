import { beforeEach, describe, expect, it, vi } from "vitest";

import { GET as listMine } from "@/app/api/me/sessions/route";
import { POST as giveUp } from "@/app/api/sessions/[sessionId]/give-up/route";
import { POST as ask } from "@/app/api/sessions/[sessionId]/questions/route";
import { GET as getResult } from "@/app/api/sessions/[sessionId]/result/route";
import { GET as getSession } from "@/app/api/sessions/[sessionId]/route";
import { POST as submit } from "@/app/api/sessions/[sessionId]/submit/route";
import { POST as startSession } from "@/app/api/sessions/route";
import { AiError } from "@/server/ai/ai-error";
import type { GradeInput, GradeResponse } from "@/server/ai/grader";
import type { JudgeInput, JudgeResponse } from "@/server/ai/judge";
import { mockGrader } from "@/server/ai/mock-grader";
import { getAdminDb } from "@/server/firebase-admin";
import { SUBMIT_LEASE_MS } from "@/server/repos/attempts-repo";
import { ANSWER_MAX_LENGTH, SESSION_EXPIRY_MS } from "@/shared/game";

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
const SECRET = "SECRET_SOLUTION_TEXT";
const USAGE = { inputTokens: 1, outputTokens: 1, cacheReadTokens: 0, cacheWriteTokens: 0 };
let seq = 0;
const newRequestId = () => `req-${Date.now()}-${++seq}`;

/** R1 60 필수, R2 30, R3 10 */
const graded = (...met: string[]): GradeResponse => ({
  output: {
    criteria: ["R1", "R2", "R3"].map((criterionId) => ({
      criterionId,
      met: met.includes(criterionId),
      rationale: `근거 ${criterionId}`,
    })),
  },
  usage: USAGE,
});

function call(
  handler: (request: Request, context: never) => Promise<Response>,
  token: string | null,
  sessionId: string,
  body?: unknown,
) {
  return handler(
    new Request(`http://localhost/api/sessions/${sessionId}/x`, {
      method: body === undefined ? "GET" : "POST",
      headers: token ? { authorization: `Bearer ${token}` } : {},
      ...(body === undefined
        ? {}
        : { body: typeof body === "string" ? body : JSON.stringify(body) }),
    }),
    { params: Promise.resolve({ sessionId }) } as never,
  );
}

const post = (token: string | null, sessionId: string, body: unknown) =>
  call(submit, token, sessionId, body);
const answer = (token: string | null, sessionId: string, text = "내 추리") =>
  post(token, sessionId, { answer: text, requestId: newRequestId() });
const quit = (token: string | null, sessionId: string, requestId = newRequestId()) =>
  call(giveUp, token, sessionId, { requestId });
const result = (token: string | null, sessionId: string) => call(getResult, token, sessionId);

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
  return { token: user.idToken, uid: user.uid, sessionId: session.id };
}

const sessionDoc = async (id: string) => (await db().doc(`gameSessions/${id}`).get()).data()!;
const attemptDocs = async (id: string) =>
  (await db().collection(`gameSessions/${id}/attempts`).get()).docs;
const requestDoc = async (id: string, requestId: string) =>
  (await db().doc(`gameSessions/${id}/requests/${requestId}`).get()).data();

beforeEach(async () => {
  await clearFirestore();
  gradeFn.mockReset();
  judgeFn.mockReset();
  gradeFn.mockResolvedValue(graded());
  judgeFn.mockResolvedValue({ output: { verdict: "YES", clueId: null }, usage: USAGE });
  await db().doc("cases/case-a").set(FIXTURE_CASE_DOC);
  await db()
    .doc("caseSecrets/case-a/versions/1")
    .set({ ...fixtureSecret("APPROVED"), caseId: "case-a" });
});

describe("POST /submit scoring", () => {
  it("80+ with the required criterion solves the case", async () => {
    const { token, sessionId } = await setup();
    gradeFn.mockResolvedValue(graded("R1", "R2"));
    const res = await answer(token, sessionId, "  진범은 A다  ");
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      score: 90,
      isCorrect: true,
      attemptsRemaining: 2,
      status: "SOLVED",
    });
    const session = await sessionDoc(sessionId);
    expect(session.status).toBe("SOLVED");
    expect(session.score).toBe(90);
    expect(session.attemptCount).toBe(1);
    expect(session.completedAt).toBeDefined();
    expect(session.inFlight).toBeUndefined();
    const [attempt] = await attemptDocs(sessionId);
    expect(attempt.data()).toMatchObject({ answer: "진범은 A다", score: 90, passed: true });
    expect(attempt.data().criteriaResults).toHaveLength(3);
  });

  it("exactly 80 needs the required criterion", async () => {
    const { token, sessionId } = await setup();
    await db()
      .doc("caseSecrets/case-a/versions/1")
      .update({
        scoringRubric: [
          { id: "R1", description: "핵심", points: 20, required: true },
          { id: "R2", description: "동기", points: 70, required: false },
          { id: "R3", description: "방법", points: 10, required: false },
        ],
      });
    gradeFn.mockResolvedValue(graded("R2", "R3"));
    const res = await answer(token, sessionId);
    expect(await res.json()).toMatchObject({ score: 80, isCorrect: false, status: "IN_PROGRESS" });
  });

  it("the required criterion alone below 80 stays in progress", async () => {
    const { token, sessionId } = await setup();
    gradeFn.mockResolvedValue(graded("R1"));
    expect(await (await answer(token, sessionId)).json()).toMatchObject({
      score: 60,
      isCorrect: false,
      attemptsRemaining: 2,
      status: "IN_PROGRESS",
    });
  });

  it("a model claiming a total or pass flag cannot change the outcome", async () => {
    const { token, sessionId } = await setup();
    gradeFn.mockResolvedValue({
      output: { ...graded().output, score: 100, passed: true } as never,
      usage: USAGE,
    });
    expect(await (await answer(token, sessionId)).json()).toMatchObject({
      score: 0,
      isCorrect: false,
    });
  });

  it("the third wrong answer fails the case; the best score is kept", async () => {
    const { token, sessionId } = await setup();
    gradeFn.mockResolvedValueOnce(graded("R1"));
    gradeFn.mockResolvedValueOnce(graded("R3"));
    gradeFn.mockResolvedValueOnce(graded());
    await answer(token, sessionId, "첫째");
    await answer(token, sessionId, "둘째");
    const third = await (await answer(token, sessionId, "셋째")).json();
    expect(third).toMatchObject({ attemptsRemaining: 0, status: "FAILED" });
    const session = await sessionDoc(sessionId);
    expect(session.status).toBe("FAILED");
    expect(session.score).toBe(60);
    expect((await answer(token, sessionId, "넷째")).status).toBe(409);
    expect(gradeFn).toHaveBeenCalledTimes(3);
  });

  it("works end to end with the mock grader", async () => {
    const { token, sessionId } = await setup();
    gradeFn.mockImplementation((input) => mockGrader.grade(input));
    expect(await (await answer(token, sessionId, "R2 R3")).json()).toMatchObject({ score: 40 });
    expect(await (await answer(token, sessionId, "R1 R2")).json()).toMatchObject({
      score: 90,
      status: "SOLVED",
    });
  });
});

describe("no leak before the end", () => {
  it("responses never carry the solution, criteria or model rationale", async () => {
    const { token, sessionId } = await setup();
    gradeFn.mockResolvedValue({
      output: {
        criteria: ["R1", "R2", "R3"].map((criterionId) => ({
          criterionId,
          met: false,
          rationale: `진상은 ${SECRET}`,
        })),
      },
      usage: USAGE,
    });
    const text = await (await answer(token, sessionId)).text();
    expect(text).not.toContain(SECRET);
    expect(text).not.toContain("핵심 원인");
    expect(text).not.toContain("R1");
    expect(text).not.toContain("근거");
    const view = await (await call(getSession, token, sessionId)).text();
    expect(view).not.toContain(SECRET);
    expect(view).not.toContain("핵심 원인");
  });

  it("the result is 403 while in progress, with nothing secret", async () => {
    const { token, sessionId } = await setup();
    gradeFn.mockResolvedValue(graded("R1"));
    await answer(token, sessionId);
    const res = await result(token, sessionId);
    expect(res.status).toBe(403);
    const text = await res.text();
    expect(text).not.toContain(SECRET);
    expect(text).not.toContain("핵심 원인");
    expect(text).not.toContain("근거 R1");
  });

  it("logs neither the answer nor the rationale", async () => {
    const { token, sessionId } = await setup();
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    await answer(token, sessionId, "ANSWER_PRIVATE_MARKER");
    const logged = info.mock.calls.flat().join(" ");
    info.mockRestore();
    expect(logged).toContain("[ai] grade");
    expect(logged).not.toContain("ANSWER_PRIVATE_MARKER");
    expect(logged).not.toContain("근거");
    expect(logged).not.toContain(SECRET);
  });

  it("the grader gets the pinned solution and criteria, but no points", async () => {
    const { token, sessionId } = await setup();
    await db().doc("cases/case-a").update({ contentVersion: 2 });
    await db()
      .doc("caseSecrets/case-a/versions/2")
      .set({
        ...fixtureSecret("APPROVED"),
        caseId: "case-a",
        contentVersion: 2,
        solution: "NEW_SOLUTION",
      });
    await answer(token, sessionId);
    const input = gradeFn.mock.calls[0][0];
    expect(input.solution).toBe(SECRET);
    expect(input.criteria[0]).toEqual({ id: "R1", description: "핵심 원인" });
  });
});

describe("idempotency and concurrency", () => {
  it("a repeated requestId returns the stored result without grading or counting", async () => {
    const { token, sessionId } = await setup();
    const body = { answer: "같은 답", requestId: newRequestId() };
    gradeFn.mockResolvedValue(graded("R1"));
    const first = await (await post(token, sessionId, body)).json();
    gradeFn.mockResolvedValue(graded("R1", "R2"));
    expect(await (await post(token, sessionId, body)).json()).toEqual(first);
    expect(gradeFn).toHaveBeenCalledTimes(1);
    expect((await sessionDoc(sessionId)).attemptCount).toBe(1);
    expect(await attemptDocs(sessionId)).toHaveLength(1);
  });

  it("the stored result survives the session ending", async () => {
    const { token, sessionId } = await setup();
    gradeFn.mockResolvedValue(graded("R1", "R2"));
    const body = { answer: "정답", requestId: newRequestId() };
    const first = await (await post(token, sessionId, body)).json();
    expect(await (await post(token, sessionId, body)).json()).toEqual(first);
  });

  it("rejects a requestId reused for another answer or request kind", async () => {
    const { token, sessionId } = await setup();
    const requestId = newRequestId();
    await post(token, sessionId, { answer: "원래 답", requestId });
    expect((await post(token, sessionId, { answer: "바꾼 답", requestId })).status).toBe(400);
    expect((await quit(token, sessionId, requestId)).status).toBe(400);
    expect((await sessionDoc(sessionId)).status).toBe("IN_PROGRESS");
    expect(gradeFn).toHaveBeenCalledTimes(1);
  });

  it("simultaneous sends of one request grade once and count once", async () => {
    const { token, sessionId } = await setup();
    const body = { answer: "동시 답", requestId: newRequestId() };
    const responses = await Promise.all([1, 2, 3, 4].map(() => post(token, sessionId, body)));
    const statuses = responses.map((r) => r.status);
    expect(statuses.every((s) => s === 200 || s === 409)).toBe(true);
    expect(statuses).toContain(200);
    expect(gradeFn).toHaveBeenCalledTimes(1);
    expect((await sessionDoc(sessionId)).attemptCount).toBe(1);
  });

  it("a different answer during grading gets 409 and costs nothing", async () => {
    const { token, sessionId } = await setup();
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    gradeFn.mockImplementation(async () => {
      await gate;
      return graded();
    });
    const first = answer(token, sessionId, "먼저");
    await vi.waitFor(() => expect(gradeFn).toHaveBeenCalledTimes(1));
    expect((await answer(token, sessionId, "나중")).status).toBe(409);
    release();
    expect((await first).status).toBe(200);
    expect((await sessionDoc(sessionId)).attemptCount).toBe(1);
  });

  it("questions and answers share one in-flight slot", async () => {
    const { token, sessionId } = await setup();
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    gradeFn.mockImplementation(async () => {
      await gate;
      return graded();
    });
    const pending = answer(token, sessionId);
    await vi.waitFor(() => expect(gradeFn).toHaveBeenCalledTimes(1));
    const question = await call(ask, token, sessionId, {
      question: "채점 중 질문",
      requestId: newRequestId(),
    });
    expect(question.status).toBe(409);
    expect(judgeFn).not.toHaveBeenCalled();
    release();
    await pending;
  });
});

describe("failure and recovery", () => {
  const failures: [string, unknown, number][] = [
    ["timeout", new AiError("timeout"), 503],
    ["upstream", new AiError("upstream", "status 500"), 503],
    ["invalid output", new AiError("invalid-output"), 503],
    ["bad key", new AiError("config", "auth"), 503],
    ["refusal", new AiError("refused"), 400],
    ["unexpected error", new Error(`boom ${SECRET}`), 500],
  ];
  it.each(failures)("%s: not counted, lease freed, no leak", async (_n, error, status) => {
    const { token, sessionId } = await setup();
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    gradeFn.mockRejectedValue(error);
    const requestId = newRequestId();
    const res = await post(token, sessionId, { answer: "실패할 답", requestId });
    log.mockRestore();
    expect(res.status).toBe(status);
    expect(await res.text()).not.toContain(SECRET);
    const session = await sessionDoc(sessionId);
    expect(session.attemptCount).toBe(0);
    expect(session.status).toBe("IN_PROGRESS");
    expect(session.inFlight).toBeUndefined();
    expect(await attemptDocs(sessionId)).toHaveLength(0);
    expect((await requestDoc(sessionId, requestId))?.status).toBe("FAILED");
  });

  it.each([
    ["a missing criterion", { criteria: [{ criterionId: "R1", met: true, rationale: "" }] }],
    [
      "an unknown criterion",
      {
        criteria: ["R1", "R2", "R3", "R9"].map((criterionId) => ({
          criterionId,
          met: true,
          rationale: "",
        })),
      },
    ],
  ])("a model answer with %s does not use up an attempt", async (_name, output) => {
    const { token, sessionId } = await setup();
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    gradeFn.mockResolvedValue({ output, usage: USAGE });
    const res = await answer(token, sessionId);
    log.mockRestore();
    expect(res.status).toBe(503);
    expect((await sessionDoc(sessionId)).attemptCount).toBe(0);
    expect((await sessionDoc(sessionId)).inFlight).toBeUndefined();
  });

  it("the same requestId can retry after a failure and counts once", async () => {
    const { token, sessionId } = await setup();
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    gradeFn.mockRejectedValueOnce(new AiError("timeout"));
    const body = { answer: "재시도 답", requestId: newRequestId() };
    expect((await post(token, sessionId, body)).status).toBe(503);
    log.mockRestore();
    expect(await (await post(token, sessionId, body)).json()).toMatchObject({
      attemptsRemaining: 2,
    });
    expect(await attemptDocs(sessionId)).toHaveLength(1);
  });

  it("a crashed server's lease blocks until it expires, then is reclaimed", async () => {
    const { token, sessionId } = await setup();
    const crashed = newRequestId();
    await db().doc(`gameSessions/${sessionId}/requests/${crashed}`).set({
      kind: "submit",
      status: "PENDING",
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    await db()
      .doc(`gameSessions/${sessionId}`)
      .update({
        inFlight: {
          requestId: crashed,
          kind: "submit",
          expiresAt: new Date(Date.now() + SUBMIT_LEASE_MS),
        },
      });
    expect((await answer(token, sessionId)).status).toBe(409);
    expect(gradeFn).not.toHaveBeenCalled();

    await db()
      .doc(`gameSessions/${sessionId}`)
      .update({ "inFlight.expiresAt": new Date(Date.now() - 1000) });
    expect((await answer(token, sessionId)).status).toBe(200);
    expect((await sessionDoc(sessionId)).attemptCount).toBe(1);
    expect((await requestDoc(sessionId, crashed))?.status).toBe("FAILED");
  });

  it("a slow grade whose lease was taken over writes nothing", async () => {
    const { token, sessionId } = await setup();
    const other = newRequestId();
    gradeFn.mockImplementationOnce(async () => {
      await db()
        .doc(`gameSessions/${sessionId}`)
        .update({
          inFlight: {
            requestId: other,
            kind: "submit",
            expiresAt: new Date(Date.now() + SUBMIT_LEASE_MS),
          },
        });
      return graded("R1", "R2");
    });
    expect((await answer(token, sessionId)).status).toBe(409);
    const session = await sessionDoc(sessionId);
    expect(session.attemptCount).toBe(0);
    expect(session.status).toBe("IN_PROGRESS");
    expect(session.inFlight.requestId).toBe(other);
  });

  it("a grade that finishes after giving up is discarded", async () => {
    const { token, sessionId } = await setup();
    gradeFn.mockImplementationOnce(async () => {
      expect((await quit(token, sessionId)).status).toBe(200);
      return graded("R1", "R2");
    });
    const res = await answer(token, sessionId);
    expect(res.status).toBe(409);
    expect((await res.json()).message).toBe("이미 끝난 사건입니다.");
    const session = await sessionDoc(sessionId);
    expect(session.status).toBe("GAVE_UP");
    expect(session.attemptCount).toBe(0);
    expect(session.inFlight).toBeUndefined();
    expect(await attemptDocs(sessionId)).toHaveLength(0);
  });

  it("a missing secret is 503 and frees the lease", async () => {
    const { token, sessionId } = await setup();
    await db().doc("caseSecrets/case-a/versions/1").delete();
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await answer(token, sessionId);
    log.mockRestore();
    expect(res.status).toBe(503);
    expect((await sessionDoc(sessionId)).inFlight).toBeUndefined();
  });
});

describe("validation and access", () => {
  it("requires a token and hides other users' sessions", async () => {
    const { sessionId } = await setup();
    expect((await answer(null, sessionId)).status).toBe(401);
    expect((await quit(null, sessionId)).status).toBe(401);
    expect((await result(null, sessionId)).status).toBe(401);
    const stranger = await signUpAnonymous();
    for (const id of [sessionId, "missing-session"]) {
      expect((await answer(stranger.idToken, id)).status).toBe(404);
      expect((await quit(stranger.idToken, id)).status).toBe(404);
    }
    expect(gradeFn).not.toHaveBeenCalled();
    expect((await sessionDoc(sessionId)).status).toBe("IN_PROGRESS");
  });

  it("another user cannot read a finished session's result", async () => {
    const { token, sessionId } = await setup();
    await quit(token, sessionId);
    const stranger = await signUpAnonymous();
    const res = await result(stranger.idToken, sessionId);
    expect(res.status).toBe(404);
    expect(await res.text()).not.toContain(SECRET);
  });

  it.each([
    ["blank answer", { answer: "   ", requestId: "req-valid-01" }],
    ["too long", { answer: "가".repeat(ANSWER_MAX_LENGTH + 1), requestId: "req-valid-02" }],
    ["short requestId", { answer: "답", requestId: "short" }],
    ["missing requestId", { answer: "답" }],
    ["malformed JSON", "{oops"],
  ])("rejects %s", async (_name, body) => {
    const { token, sessionId } = await setup();
    expect((await post(token, sessionId, body)).status).toBe(400);
    expect(gradeFn).not.toHaveBeenCalled();
  });

  it("accepts an answer at the limit", async () => {
    const { token, sessionId } = await setup();
    expect((await answer(token, sessionId, "가".repeat(ANSWER_MAX_LENGTH))).status).toBe(200);
  });

  it.each(["SOLVED", "FAILED", "GAVE_UP", "EXPIRED"])("rejects submit in %s", async (status) => {
    const { token, sessionId } = await setup();
    await db().doc(`gameSessions/${sessionId}`).update({ status });
    expect((await answer(token, sessionId)).status).toBe(409);
    expect(gradeFn).not.toHaveBeenCalled();
  });
});

describe("POST /give-up", () => {
  it("ends the session and reveals the result", async () => {
    const { token, sessionId } = await setup();
    const before = await result(token, sessionId);
    expect(before.status).toBe(403);
    const res = await quit(token, sessionId);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.session).toMatchObject({ id: sessionId, status: "GAVE_UP" });
    expect(body.session.completedAt).toBeDefined();
    expect(JSON.stringify(body)).not.toContain(SECRET);
    expect((await sessionDoc(sessionId)).status).toBe("GAVE_UP");
    expect((await result(token, sessionId)).status).toBe(200);
  });

  it("a repeated requestId returns the same result; a new one is 409", async () => {
    const { token, sessionId } = await setup();
    const requestId = newRequestId();
    const first = await (await quit(token, sessionId, requestId)).json();
    expect(await (await quit(token, sessionId, requestId)).json()).toEqual(first);
    expect((await quit(token, sessionId)).status).toBe(409);
  });

  it("simultaneous give-ups end the session once", async () => {
    const { token, sessionId } = await setup();
    const responses = await Promise.all([1, 2, 3].map(() => quit(token, sessionId)));
    expect(responses.map((r) => r.status).sort()).toEqual([200, 409, 409]);
    expect((await sessionDoc(sessionId)).version).toBe(1);
  });

  it.each(["SOLVED", "FAILED", "EXPIRED"])("cannot change a session in %s", async (status) => {
    const { token, sessionId } = await setup();
    await db().doc(`gameSessions/${sessionId}`).update({ status });
    expect((await quit(token, sessionId)).status).toBe(409);
    expect((await sessionDoc(sessionId)).status).toBe(status);
  });

  it("a new session can start afterwards", async () => {
    const { token, sessionId } = await setup();
    await quit(token, sessionId);
    const res = await startSession(
      new Request("http://localhost/api/sessions", {
        method: "POST",
        headers: { authorization: `Bearer ${token}` },
        body: JSON.stringify({ caseId: "case-a", requestId: newRequestId() }),
      }),
      {},
    );
    expect(res.status).toBe(201);
    expect((await res.json()).session.id).not.toBe(sessionId);
  });
});

describe("GET /result", () => {
  it("shows the solution, stats and per-attempt breakdown once solved", async () => {
    const { token, sessionId } = await setup();
    gradeFn.mockResolvedValueOnce(graded("R1"));
    gradeFn.mockResolvedValueOnce(graded("R1", "R2"));
    await answer(token, sessionId, "첫 답");
    await answer(token, sessionId, "둘째 답");
    const res = await result(token, sessionId);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const body = await res.json();
    expect(body).toMatchObject({
      score: 90,
      isCorrect: true,
      solution: SECRET,
      case: { title: FIXTURE_CASE_DOC.title },
      session: { status: "SOLVED", attemptCount: 2 },
    });
    expect(body.attempts.map((a: { answer: string }) => a.answer)).toEqual(["첫 답", "둘째 답"]);
    expect(body.attempts[1].criteria[0]).toEqual({
      description: "핵심 원인",
      points: 60,
      required: true,
      met: true,
      rationale: "근거 R1",
    });
    expect(JSON.stringify(body)).not.toContain("hints");
    expect(JSON.stringify(body)).not.toContain("userId");
  });

  it.each(["FAILED", "GAVE_UP", "EXPIRED"])("is available in %s", async (status) => {
    const { token, sessionId } = await setup();
    await db().doc(`gameSessions/${sessionId}`).update({ status });
    const body = await (await result(token, sessionId)).json();
    expect(body).toMatchObject({ solution: SECRET, score: null, isCorrect: false, attempts: [] });
  });

  it("opens when the expiry time has passed", async () => {
    const { token, sessionId } = await setup();
    await db()
      .doc(`gameSessions/${sessionId}`)
      .update({ lastActivityAt: new Date(Date.now() - SESSION_EXPIRY_MS - 1000) });
    const body = await (await result(token, sessionId)).json();
    expect(body.session.status).toBe("EXPIRED");
    expect(body.solution).toBe(SECRET);
  });

  it("uses the solution of the version pinned to the session", async () => {
    const { token, sessionId } = await setup();
    await db().doc("cases/case-a").update({ contentVersion: 2 });
    await db()
      .doc("caseSecrets/case-a/versions/2")
      .set({
        ...fixtureSecret("APPROVED"),
        caseId: "case-a",
        contentVersion: 2,
        solution: "NEW_SOLUTION",
      });
    await quit(token, sessionId);
    expect((await (await result(token, sessionId)).json()).solution).toBe(SECRET);
  });

  it("a missing secret is 503", async () => {
    const { token, sessionId } = await setup();
    await quit(token, sessionId);
    await db().doc("caseSecrets/case-a/versions/1").delete();
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await result(token, sessionId);
    log.mockRestore();
    expect(res.status).toBe(503);
  });
});

describe("GET /api/me/sessions records", () => {
  const records = async (token: string) =>
    (await (
      await listMine(
        new Request("http://localhost/api/me/sessions", {
          headers: { authorization: `Bearer ${token}` },
        }),
        {},
      )
    ).json()) as { sessions: Record<string, unknown>[] };

  it("includes the case title and score, nothing secret", async () => {
    const { token, sessionId } = await setup();
    gradeFn.mockResolvedValue(graded("R1", "R2"));
    await answer(token, sessionId);
    const { sessions } = await records(token);
    expect(sessions).toHaveLength(1);
    expect(sessions[0]).toMatchObject({
      id: sessionId,
      caseTitle: FIXTURE_CASE_DOC.title,
      status: "SOLVED",
      score: 90,
    });
    const text = JSON.stringify(sessions);
    expect(text).not.toContain(SECRET);
    expect(text).not.toContain("userId");
  });

  it("an unplayed session has a null score; a deleted case still lists", async () => {
    const { token } = await setup();
    await db().doc("cases/case-a").delete();
    const { sessions } = await records(token);
    expect(sessions[0]).toMatchObject({ score: null, caseTitle: "알 수 없는 사건" });
  });

  it("an empty history is an empty list", async () => {
    const user = await signUpAnonymous();
    expect(await records(user.idToken)).toEqual({ sessions: [] });
  });
});
