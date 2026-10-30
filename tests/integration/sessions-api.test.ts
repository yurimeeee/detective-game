import { beforeEach, describe, expect, it, vi } from "vitest";

import { GET as getActive } from "@/app/api/me/sessions/active/route";
import { GET as listMine } from "@/app/api/me/sessions/route";
import { GET as getQuestions } from "@/app/api/sessions/[sessionId]/questions/route";
import { GET as getSession } from "@/app/api/sessions/[sessionId]/route";
import { POST as startSession } from "@/app/api/sessions/route";
import { getAdminDb } from "@/server/firebase-admin";
import { SESSION_EXPIRY_MS } from "@/shared/game";

import { FIXTURE_CASE_DOC, fixtureSecret } from "../fixtures/cases";
import { clearFirestore, signUpAnonymous } from "./helpers";

const db = () => getAdminDb();
const SECRET = "SECRET_SOLUTION_TEXT";
let reqSeq = 0;
const requestId = () => `req-${Date.now()}-${++reqSeq}`;

async function seedCase(id: string, patch: Record<string, unknown> = {}, withSecret = true) {
  await db()
    .doc(`cases/${id}`)
    .set({ ...FIXTURE_CASE_DOC, ...patch });
  if (withSecret) {
    const version = (patch.contentVersion as number | undefined) ?? 1;
    await db()
      .doc(`caseSecrets/${id}/versions/${version}`)
      .set({ ...fixtureSecret("APPROVED"), caseId: id, contentVersion: version });
  }
}

function start(token: string | null, body: unknown) {
  return startSession(
    new Request("http://localhost/api/sessions", {
      method: "POST",
      headers: token ? { authorization: `Bearer ${token}` } : {},
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
    {},
  );
}

const get = (token: string, sessionId: string) =>
  getSession(
    new Request(`http://localhost/api/sessions/${sessionId}`, {
      headers: { authorization: `Bearer ${token}` },
    }),
    { params: Promise.resolve({ sessionId }) },
  );

const page = (token: string, sessionId: string, query = "") =>
  getQuestions(
    new Request(`http://localhost/api/sessions/${sessionId}/questions${query}`, {
      headers: { authorization: `Bearer ${token}` },
    }),
    { params: Promise.resolve({ sessionId }) },
  );

const active = (token: string, caseId: string) =>
  getActive(
    new Request(`http://localhost/api/me/sessions/active?caseId=${caseId}`, {
      headers: { authorization: `Bearer ${token}` },
    }),
    {},
  );

async function startOk(token: string, caseId = "case-a") {
  const res = await start(token, { caseId, requestId: requestId() });
  const body = await res.json();
  return { status: res.status, ...body } as {
    status: number;
    session: { id: string; status: string; caseId: string };
    resumed: boolean;
  };
}

async function addQuestions(sessionId: string, count: number, clueEvery = 0) {
  const batch = db().batch();
  for (let i = 1; i <= count; i++) {
    batch.set(db().doc(`gameSessions/${sessionId}/questions/q${String(i).padStart(2, "0")}`), {
      requestId: `req-question-${i}`,
      text: `질문 ${i}`,
      verdict: "YES",
      message: `답변 ${i}`,
      ...(clueEvery && i % clueEvery === 0 ? { clueId: "C1" } : {}),
      createdAt: new Date(Date.UTC(2026, 9, 30, 0, 0, i)),
    });
  }
  await batch.commit();
}

let alice: { uid: string; idToken: string };
let bob: { uid: string; idToken: string };

beforeEach(async () => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
  await clearFirestore();
  await seedCase("case-a");
  await seedCase("case-v3", { contentVersion: 3 });
  await seedCase("case-hidden", { published: false });
  await seedCase("case-nosecret", {}, false);
  [alice, bob] = await Promise.all([signUpAnonymous(), signUpAnonymous()]);
});

describe("POST /api/sessions", () => {
  it("creates a session pinned to the current content version", async () => {
    const res = await startOk(alice.idToken, "case-v3");
    expect(res.status).toBe(201);
    expect(res.resumed).toBe(false);
    expect(res.session).toMatchObject({
      caseId: "case-v3",
      status: "IN_PROGRESS",
      questionCount: 0,
    });
    expect(res.session).not.toHaveProperty("userId");
    const stored = (await db().doc(`gameSessions/${res.session.id}`).get()).data();
    expect(stored).toMatchObject({ userId: alice.uid, caseVersion: 3, version: 0 });
    expect((await db().doc(`users/${alice.uid}`).get()).exists).toBe(true);
  });

  it("resumes the same in-progress session instead of creating another", async () => {
    const first = await startOk(alice.idToken);
    const second = await startOk(alice.idToken);
    expect(second.status).toBe(200);
    expect(second.resumed).toBe(true);
    expect(second.session.id).toBe(first.session.id);
  });

  it("converges concurrent starts into one session", async () => {
    const results = await Promise.all(Array.from({ length: 5 }, () => startOk(alice.idToken)));
    expect(new Set(results.map((r) => r.session.id)).size).toBe(1);
    const owned = await db().collection("gameSessions").where("userId", "==", alice.uid).get();
    expect(owned.size).toBe(1);
  });

  it("keeps sessions separate per user and per case", async () => {
    const a = await startOk(alice.idToken);
    const b = await startOk(bob.idToken);
    const a2 = await startOk(alice.idToken, "case-v3");
    expect(new Set([a.session.id, b.session.id, a2.session.id]).size).toBe(3);
  });

  it("starts fresh after the active session ended", async () => {
    const first = await startOk(alice.idToken);
    await db().doc(`gameSessions/${first.session.id}`).update({ status: "GAVE_UP" });
    const next = await startOk(alice.idToken);
    expect(next.status).toBe(201);
    expect(next.session.id).not.toBe(first.session.id);
  });

  it("persists expiry of a stale active session and starts a new one", async () => {
    const first = await startOk(alice.idToken);
    const stale = new Date(Date.now() - SESSION_EXPIRY_MS - 1000);
    await db().doc(`gameSessions/${first.session.id}`).update({ lastActivityAt: stale });
    const next = await startOk(alice.idToken);
    expect(next.session.id).not.toBe(first.session.id);
    const old = (await db().doc(`gameSessions/${first.session.id}`).get()).data();
    expect(old).toMatchObject({ status: "EXPIRED", version: 1 });
  });

  it.each([
    ["an unpublished case", "case-hidden", 404],
    ["a missing case", "case-nope", 404],
    ["a published case without its secret", "case-nosecret", 503],
  ])("refuses %s", async (_label, caseId, status) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await start(alice.idToken, { caseId, requestId: requestId() });
    expect(res.status).toBe(status);
    const owned = await db().collection("gameSessions").get();
    expect(owned.size).toBe(0);
  });

  it.each([
    ["malformed JSON", "{"],
    ["missing requestId", { caseId: "case-a" }],
    ["bad caseId", { caseId: "../x", requestId: "req-12345678" }],
    ["short requestId", { caseId: "case-a", requestId: "x" }],
  ])("rejects %s with 400", async (_label, body) => {
    const res = await start(alice.idToken, body);
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ code: "INVALID_ARGUMENT" });
  });

  it("requires a valid token", async () => {
    expect((await start(null, { caseId: "case-a", requestId: requestId() })).status).toBe(401);
  });
});

describe("GET /api/sessions/:id", () => {
  it("returns the owner's session, public case info and questions without secrets", async () => {
    const { session } = await startOk(alice.idToken);
    await db().doc("cases/case-a").update({ solution: SECRET }); // 공개 문서에 섞인 비밀
    await addQuestions(session.id, 3, 2);
    const res = await get(alice.idToken, session.id);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.session.id).toBe(session.id);
    expect(body.case).toMatchObject({ id: "case-a", title: FIXTURE_CASE_DOC.title });
    expect(body.questions.map((q: { text: string }) => q.text)).toEqual([
      "질문 1",
      "질문 2",
      "질문 3",
    ]);
    expect(body.questions.map((q: { isKeyClue: boolean }) => q.isKeyClue)).toEqual([
      false,
      true,
      false,
    ]);
    expect(body.nextCursor).toBeUndefined();
    const raw = JSON.stringify(body);
    expect(raw).not.toContain(SECRET);
    expect(raw).not.toMatch(/clueId|"C1"|userId|caseVersion|inFlight|"version"/);
  });

  it("still opens after the case is unpublished", async () => {
    const { session } = await startOk(alice.idToken);
    await db().doc("cases/case-a").update({ published: false });
    expect((await get(alice.idToken, session.id)).status).toBe(200);
  });

  it("hides other users' sessions, missing and malformed ids as the same 404", async () => {
    const { session } = await startOk(alice.idToken);
    for (const id of [session.id, "missing-session", "..%2Fusers"]) {
      const res = await get(bob.idToken, id);
      expect(res.status).toBe(404);
      expect(await res.json()).toMatchObject({ code: "NOT_FOUND" });
    }
  });

  it("reports expiry on read", async () => {
    const { session } = await startOk(alice.idToken);
    await db()
      .doc(`gameSessions/${session.id}`)
      .update({ lastActivityAt: new Date(Date.now() - SESSION_EXPIRY_MS - 1) });
    expect((await (await get(alice.idToken, session.id)).json()).session.status).toBe("EXPIRED");
  });
});

describe("GET /api/sessions/:id/questions", () => {
  it("pages from newest to oldest, each page in display order", async () => {
    const { session } = await startOk(alice.idToken);
    await addQuestions(session.id, 25);
    const first = await (await get(alice.idToken, session.id)).json();
    expect(first.questions).toHaveLength(20);
    expect(first.questions[0].text).toBe("질문 6");
    expect(first.questions.at(-1).text).toBe("질문 25");
    expect(first.nextCursor).toBe("q06");

    const second = await (
      await page(alice.idToken, session.id, `?cursor=${first.nextCursor}`)
    ).json();
    expect(second.questions.map((q: { text: string }) => q.text)).toEqual([
      "질문 1",
      "질문 2",
      "질문 3",
      "질문 4",
      "질문 5",
    ]);
    expect(second.nextCursor).toBeUndefined();
  });

  it("honours limit", async () => {
    const { session } = await startOk(alice.idToken);
    await addQuestions(session.id, 5);
    const body = await (await page(alice.idToken, session.id, "?limit=2")).json();
    expect(body.questions.map((q: { text: string }) => q.text)).toEqual(["질문 4", "질문 5"]);
    expect(body.nextCursor).toBe("q04");
  });

  it.each(["?cursor=not-a-question", "?cursor=..%2Fx", "?limit=0", "?limit=21", "?limit=abc"])(
    "rejects %s with 400",
    async (query) => {
      const { session } = await startOk(alice.idToken);
      expect((await page(alice.idToken, session.id, query)).status).toBe(400);
    },
  );

  it("is owner-only", async () => {
    const { session } = await startOk(alice.idToken);
    expect((await page(bob.idToken, session.id)).status).toBe(404);
  });
});

describe("GET /api/me/sessions(/active)", () => {
  it("reports the active session for a case until it ends", async () => {
    expect(await (await active(alice.idToken, "case-a")).json()).toEqual({ session: null });
    const { session } = await startOk(alice.idToken);
    expect((await (await active(alice.idToken, "case-a")).json()).session.id).toBe(session.id);
    expect(await (await active(bob.idToken, "case-a")).json()).toEqual({ session: null });

    await db().doc(`gameSessions/${session.id}`).update({ status: "SOLVED" });
    expect(await (await active(alice.idToken, "case-a")).json()).toEqual({ session: null });
  });

  it("rejects a missing or malformed caseId", async () => {
    expect((await active(alice.idToken, "")).status).toBe(400);
    expect((await active(alice.idToken, "..%2Fx")).status).toBe(400);
  });

  it("lists only the caller's sessions", async () => {
    const a = await startOk(alice.idToken);
    await startOk(bob.idToken);
    const res = await listMine(
      new Request("http://localhost/api/me/sessions", {
        headers: { authorization: `Bearer ${alice.idToken}` },
      }),
      {},
    );
    const body = await res.json();
    expect(body.sessions.map((s: { id: string }) => s.id)).toEqual([a.session.id]);
  });
});
