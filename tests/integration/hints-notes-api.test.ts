import { beforeEach, describe, expect, it, vi } from "vitest";

import { GET as listHints, POST as reveal } from "@/app/api/sessions/[sessionId]/hints/route";
import { GET as getNote, PUT as putNote } from "@/app/api/sessions/[sessionId]/notes/route";
import { POST as ask } from "@/app/api/sessions/[sessionId]/questions/route";
import { GET as getSession } from "@/app/api/sessions/[sessionId]/route";
import { POST as startSession } from "@/app/api/sessions/route";
import type { JudgeInput, JudgeResponse } from "@/server/ai/judge";
import { getAdminDb } from "@/server/firebase-admin";
import { NOTE_MAX_LENGTH } from "@/shared/game";

import { FIXTURE_CASE_DOC, fixtureSecret } from "../fixtures/cases";
import { clearFirestore, signUpAnonymous } from "./helpers";

const judgeFn = vi.hoisted(() => vi.fn<(input: JudgeInput) => Promise<JudgeResponse>>());
vi.mock("@/server/ai/get-judge", () => ({
  getQuestionJudge: () => ({ model: "test", judge: judgeFn }),
}));

const db = () => getAdminDb();
let seq = 0;
const newRequestId = () => `req-${Date.now()}-${++seq}`;

function call(
  handler: (request: Request, context: never) => Promise<Response>,
  method: string,
  token: string | null,
  sessionId: string,
  body?: unknown,
) {
  return handler(
    new Request(`http://localhost/api/sessions/${sessionId}/x`, {
      method,
      headers: token ? { authorization: `Bearer ${token}` } : {},
      ...(body === undefined
        ? {}
        : { body: typeof body === "string" ? body : JSON.stringify(body) }),
    }),
    { params: Promise.resolve({ sessionId }) } as never,
  );
}

const postHint = (token: string | null, sessionId: string, body: unknown) =>
  call(reveal, "POST", token, sessionId, body);
const revealLevel = (token: string, sessionId: string, level: number) =>
  postHint(token, sessionId, { level, requestId: newRequestId() });
const hintsOf = (token: string | null, sessionId: string) =>
  call(listHints, "GET", token, sessionId);
const noteOf = (token: string | null, sessionId: string) => call(getNote, "GET", token, sessionId);
const saveNote = (token: string | null, sessionId: string, body: unknown) =>
  call(putNote, "PUT", token, sessionId, body);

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
  return { token: user.idToken, sessionId: session.id };
}

const sessionDoc = async (id: string) => (await db().doc(`gameSessions/${id}`).get()).data()!;

beforeEach(async () => {
  await clearFirestore();
  judgeFn.mockReset();
  judgeFn.mockResolvedValue({
    output: { verdict: "YES", clueId: null },
    usage: { inputTokens: 1, outputTokens: 1, cacheReadTokens: 0, cacheWriteTokens: 0 },
  });
  await db().doc("cases/case-a").set(FIXTURE_CASE_DOC);
  await db()
    .doc("caseSecrets/case-a/versions/1")
    .set({ ...fixtureSecret("APPROVED"), caseId: "case-a" });
});

describe("POST /hints", () => {
  it("reveals 1→2→3 in order and then stops", async () => {
    const { token, sessionId } = await setup();
    for (const level of [1, 2, 3]) {
      const res = await revealLevel(token, sessionId, level);
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ hintLevel: level, hintText: `힌트 ${level}` });
      expect((await sessionDoc(sessionId)).hintLevel).toBe(level);
    }
    const res = await revealLevel(token, sessionId, 3);
    expect(res.status).toBe(409);
    expect((await sessionDoc(sessionId)).hintLevel).toBe(3);
  });

  it("returns only the requested hint, nothing else from the secret", async () => {
    const { token, sessionId } = await setup();
    const text = await (await revealLevel(token, sessionId, 1)).text();
    expect(text).not.toContain("힌트 2");
    expect(text).not.toContain("힌트 3");
    expect(text).not.toContain("SECRET_SOLUTION_TEXT");
    expect(text).not.toContain("핵심 원인");
  });

  it.each([2, 3])("blocks skipping straight to level %i", async (level) => {
    const { token, sessionId } = await setup();
    const res = await revealLevel(token, sessionId, level);
    expect(res.status).toBe(409);
    expect(await res.text()).not.toContain(`힌트 ${level}`);
    expect((await sessionDoc(sessionId)).hintLevel).toBe(0);
  });

  it("rejects an already revealed level (stale tab) without advancing", async () => {
    const { token, sessionId } = await setup();
    await revealLevel(token, sessionId, 1);
    const res = await revealLevel(token, sessionId, 1);
    expect(res.status).toBe(409);
    expect((await sessionDoc(sessionId)).hintLevel).toBe(1);
  });

  it("a repeated requestId returns the stored hint, even after the session ends", async () => {
    const { token, sessionId } = await setup();
    const body = { level: 1, requestId: newRequestId() };
    const first = await (await postHint(token, sessionId, body)).json();
    expect(await (await postHint(token, sessionId, body)).json()).toEqual(first);
    expect((await sessionDoc(sessionId)).hintLevel).toBe(1);

    await db().doc(`gameSessions/${sessionId}`).update({ status: "GAVE_UP" });
    expect(await (await postHint(token, sessionId, body)).json()).toEqual(first);
  });

  it("rejects a requestId reused for another level or another kind of request", async () => {
    const { token, sessionId } = await setup();
    const requestId = newRequestId();
    await postHint(token, sessionId, { level: 1, requestId });
    expect((await postHint(token, sessionId, { level: 2, requestId })).status).toBe(400);

    const questionId = newRequestId();
    await call(ask, "POST", token, sessionId, { question: "질문", requestId: questionId });
    expect((await postHint(token, sessionId, { level: 2, requestId: questionId })).status).toBe(
      400,
    );
    expect((await sessionDoc(sessionId)).hintLevel).toBe(1);
  });

  it("simultaneous sends of one request reveal once", async () => {
    const { token, sessionId } = await setup();
    const body = { level: 1, requestId: newRequestId() };
    const responses = await Promise.all([1, 2, 3, 4].map(() => postHint(token, sessionId, body)));
    expect(responses.map((r) => r.status)).toEqual([200, 200, 200, 200]);
    expect((await sessionDoc(sessionId)).hintLevel).toBe(1);
  });

  it("simultaneous requests for one level from different tabs advance only once", async () => {
    const { token, sessionId } = await setup();
    const responses = await Promise.all([1, 2, 3, 4].map(() => revealLevel(token, sessionId, 1)));
    const statuses = responses.map((r) => r.status).sort();
    expect(statuses).toEqual([200, 409, 409, 409]);
    expect((await sessionDoc(sessionId)).hintLevel).toBe(1);
  });

  it("opens a hint for free on the 10th question, without a penalty", async () => {
    const { token, sessionId } = await setup();
    await db().doc(`gameSessions/${sessionId}`).update({ questionCount: 9 });
    expect(await (await hintsOf(token, sessionId)).json()).toEqual({ hints: [] });

    const res = await call(ask, "POST", token, sessionId, {
      question: "열 번째 질문",
      requestId: newRequestId(),
    });
    const body = await res.json();
    expect(body).toMatchObject({ questionCount: 10, hintLevel: 1 });
    expect(JSON.stringify(body)).not.toContain("힌트 1");
    expect(await sessionDoc(sessionId)).toMatchObject({ hintLevel: 1, earlyHintCount: 0 });
    expect(await (await hintsOf(token, sessionId)).json()).toEqual({
      hints: [{ level: 1, text: "힌트 1" }],
    });
  });

  it("counts a hint opened before its turn, and a replay does not count twice", async () => {
    const { token, sessionId } = await setup();
    const body = { level: 1, requestId: newRequestId() };
    expect((await postHint(token, sessionId, body)).status).toBe(200);
    expect((await postHint(token, sessionId, body)).status).toBe(200);
    expect(await sessionDoc(sessionId)).toMatchObject({ hintLevel: 1, earlyHintCount: 1 });
  });

  it("rejects an early hint request for a level that just opened by itself", async () => {
    const { token, sessionId } = await setup();
    await db().doc(`gameSessions/${sessionId}`).update({ questionCount: 9 });
    await call(ask, "POST", token, sessionId, { question: "열 번째", requestId: newRequestId() });
    expect((await revealLevel(token, sessionId, 1)).status).toBe(409);
    expect((await sessionDoc(sessionId)).earlyHintCount).toBe(0);
  });

  it("a hint revealed during a judgment is not lost when the judgment confirms", async () => {
    const { token, sessionId } = await setup();
    judgeFn.mockImplementationOnce(async () => {
      expect((await revealLevel(token, sessionId, 1)).status).toBe(200);
      return {
        output: { verdict: "YES", clueId: null },
        usage: { inputTokens: 1, outputTokens: 1, cacheReadTokens: 0, cacheWriteTokens: 0 },
      };
    });
    const res = await call(ask, "POST", token, sessionId, {
      question: "판정 중 힌트",
      requestId: newRequestId(),
    });
    expect(res.status).toBe(200);
    const session = await sessionDoc(sessionId);
    expect(session.hintLevel).toBe(1);
    expect(session.questionCount).toBe(1);
  });

  it("uses the hints of the version pinned to the session", async () => {
    const { token, sessionId } = await setup();
    await db().doc("cases/case-a").update({ contentVersion: 2 });
    await db()
      .doc("caseSecrets/case-a/versions/2")
      .set({
        ...fixtureSecret("APPROVED"),
        caseId: "case-a",
        contentVersion: 2,
        hints: ["새 힌트 1", "새 힌트 2", "새 힌트 3"],
      });
    expect(await (await revealLevel(token, sessionId, 1)).json()).toMatchObject({
      hintText: "힌트 1",
    });
  });

  it.each(["SOLVED", "FAILED", "GAVE_UP", "EXPIRED"])("rejects in %s", async (status) => {
    const { token, sessionId } = await setup();
    await db().doc(`gameSessions/${sessionId}`).update({ status });
    const res = await revealLevel(token, sessionId, 1);
    expect(res.status).toBe(409);
    expect((await sessionDoc(sessionId)).hintLevel).toBe(0);
  });

  it("rejects after the expiry time", async () => {
    const { token, sessionId } = await setup();
    await db()
      .doc(`gameSessions/${sessionId}`)
      .update({ lastActivityAt: new Date(Date.now() - 8 * 24 * 60 * 60 * 1000) });
    expect((await revealLevel(token, sessionId, 1)).status).toBe(409);
  });

  it("a missing secret is 503 and does not advance", async () => {
    const { token, sessionId } = await setup();
    await db().doc("caseSecrets/case-a/versions/1").delete();
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await revealLevel(token, sessionId, 1);
    log.mockRestore();
    expect(res.status).toBe(503);
    expect((await sessionDoc(sessionId)).hintLevel).toBe(0);
  });

  it("requires a token and hides other users' sessions", async () => {
    const { sessionId } = await setup();
    expect((await postHint(null, sessionId, { level: 1, requestId: newRequestId() })).status).toBe(
      401,
    );
    const stranger = await signUpAnonymous();
    for (const id of [sessionId, "missing-session"]) {
      const res = await revealLevel(stranger.idToken, id, 1);
      expect(res.status).toBe(404);
      expect(await res.text()).not.toContain("힌트 1");
    }
    expect((await sessionDoc(sessionId)).hintLevel).toBe(0);
  });

  it.each([
    ["level 0", { level: 0, requestId: "req-valid-01" }],
    ["level 4", { level: 4, requestId: "req-valid-02" }],
    ["fractional level", { level: 1.5, requestId: "req-valid-03" }],
    ["text level", { level: "1", requestId: "req-valid-04" }],
    ["missing level", { requestId: "req-valid-05" }],
    ["short requestId", { level: 1, requestId: "short" }],
    ["malformed JSON", "{oops"],
  ])("rejects %s", async (_name, body) => {
    const { token, sessionId } = await setup();
    expect((await postHint(token, sessionId, body)).status).toBe(400);
    expect((await sessionDoc(sessionId)).hintLevel).toBe(0);
  });
});

describe("GET /hints", () => {
  it("lists only revealed levels so a reload can restore them", async () => {
    const { token, sessionId } = await setup();
    expect(await (await hintsOf(token, sessionId)).json()).toEqual({ hints: [] });
    await revealLevel(token, sessionId, 1);
    await revealLevel(token, sessionId, 2);
    const text = await (await hintsOf(token, sessionId)).text();
    expect(JSON.parse(text)).toEqual({
      hints: [
        { level: 1, text: "힌트 1" },
        { level: 2, text: "힌트 2" },
      ],
    });
    expect(text).not.toContain("힌트 3");
  });

  it("the session view never carries hint text", async () => {
    const { token, sessionId } = await setup();
    await revealLevel(token, sessionId, 1);
    const res = await call(getSession, "GET", token, sessionId);
    const text = await res.text();
    expect(text).not.toContain("힌트 1");
    expect(JSON.parse(text).session.hintLevel).toBe(1);
  });

  it("stays readable after the session ends", async () => {
    const { token, sessionId } = await setup();
    await revealLevel(token, sessionId, 1);
    await db().doc(`gameSessions/${sessionId}`).update({ status: "GAVE_UP" });
    expect((await (await hintsOf(token, sessionId)).json()).hints).toHaveLength(1);
  });

  it("requires a token and hides other users' sessions", async () => {
    const { token, sessionId } = await setup();
    await revealLevel(token, sessionId, 1);
    expect((await hintsOf(null, sessionId)).status).toBe(401);
    const stranger = await signUpAnonymous();
    const res = await hintsOf(stranger.idToken, sessionId);
    expect(res.status).toBe(404);
    expect(await res.text()).not.toContain("힌트 1");
  });
});

describe("notes", () => {
  it("starts empty, saves and restores", async () => {
    const { token, sessionId } = await setup();
    expect(await (await noteOf(token, sessionId)).json()).toEqual({ body: "", updatedAt: null });

    const saved = await saveNote(token, sessionId, { body: "  용의자는\n둘이다  " });
    expect(saved.status).toBe(200);
    const { updatedAt } = await saved.json();
    expect(Date.parse(updatedAt)).not.toBeNaN();

    // 앞뒤 공백·줄바꿈까지 그대로 보존한다.
    expect(await (await noteOf(token, sessionId)).json()).toEqual({
      body: "  용의자는\n둘이다  ",
      updatedAt,
    });
  });

  it("overwrites and can be emptied", async () => {
    const { token, sessionId } = await setup();
    await saveNote(token, sessionId, { body: "처음" });
    await saveNote(token, sessionId, { body: "" });
    expect((await (await noteOf(token, sessionId)).json()).body).toBe("");
  });

  it("enforces the length limit", async () => {
    const { token, sessionId } = await setup();
    const atLimit = "가".repeat(NOTE_MAX_LENGTH);
    expect((await saveNote(token, sessionId, { body: atLimit })).status).toBe(200);
    expect((await saveNote(token, sessionId, { body: `${atLimit}가` })).status).toBe(400);
    expect((await (await noteOf(token, sessionId)).json()).body).toBe(atLimit);
  });

  it.each([
    ["missing body", {}],
    ["non-string body", { body: 1 }],
    ["malformed JSON", "{oops"],
  ])("rejects %s", async (_name, body) => {
    const { token, sessionId } = await setup();
    expect((await saveNote(token, sessionId, body)).status).toBe(400);
  });

  it("does not touch the session document", async () => {
    const { token, sessionId } = await setup();
    const before = await sessionDoc(sessionId);
    await saveNote(token, sessionId, { body: "메모" });
    const after = await sessionDoc(sessionId);
    expect(after.version).toBe(before.version);
    expect(after.lastActivityAt).toEqual(before.lastActivityAt);
  });

  it("stays available after the session ends", async () => {
    const { token, sessionId } = await setup();
    await db().doc(`gameSessions/${sessionId}`).update({ status: "SOLVED" });
    expect((await saveNote(token, sessionId, { body: "회고" })).status).toBe(200);
    expect((await (await noteOf(token, sessionId)).json()).body).toBe("회고");
  });

  it("requires a token and hides other users' notes", async () => {
    const { token, sessionId } = await setup();
    await saveNote(token, sessionId, { body: "내 메모" });
    expect((await noteOf(null, sessionId)).status).toBe(401);
    expect((await saveNote(null, sessionId, { body: "x" })).status).toBe(401);

    const stranger = await signUpAnonymous();
    const read = await noteOf(stranger.idToken, sessionId);
    expect(read.status).toBe(404);
    expect(await read.text()).not.toContain("내 메모");
    expect((await saveNote(stranger.idToken, sessionId, { body: "덮어쓰기" })).status).toBe(404);
    expect((await (await noteOf(token, sessionId)).json()).body).toBe("내 메모");
  });

  it("is never sent to the judge and never logged", async () => {
    const { token, sessionId } = await setup();
    const marker = "NOTE_PRIVATE_MARKER";
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    await saveNote(token, sessionId, { body: marker });
    await call(ask, "POST", token, sessionId, { question: "질문", requestId: newRequestId() });
    const logged = info.mock.calls.flat().join(" ");
    info.mockRestore();
    expect(judgeFn).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(judgeFn.mock.calls[0][0])).not.toContain(marker);
    expect(logged).not.toContain(marker);
  });
});
