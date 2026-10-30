import { beforeEach, describe, expect, it, vi } from "vitest";

import { getAdminDb } from "@/server/firebase-admin";
import {
  getCaseSecret,
  getPublishedCase,
  listPublishedCases,
  PublishGateError,
  setCasePublished,
} from "@/server/repos/cases-repo";
import {
  getOwnedSession,
  listOwnedSessions,
  toPublicSession,
  updateOwnedSessionInTx,
} from "@/server/repos/sessions-repo";
import { SESSION_EXPIRY_MS } from "@/shared/game";

import { FIXTURE_CASE_DOC, fixtureSecret } from "../fixtures/cases";
import { clearFirestore } from "./helpers";

const db = () => getAdminDb();
const T0 = new Date("2026-10-30T00:00:00Z");

async function seedCase(id: string, patch: Record<string, unknown> = {}, secretStatus?: string) {
  await db()
    .doc(`cases/${id}`)
    .set({ ...FIXTURE_CASE_DOC, ...patch });
  if (secretStatus) {
    await db()
      .doc(`caseSecrets/${id}/versions/1`)
      .set({ ...fixtureSecret(secretStatus as "APPROVED"), caseId: id });
  }
}

function sessionDoc(userId: string, patch: Record<string, unknown> = {}) {
  return {
    userId,
    caseId: "case-a",
    caseVersion: 1,
    status: "IN_PROGRESS",
    questionCount: 0,
    hintLevel: 0,
    attemptCount: 0,
    startedAt: T0,
    lastActivityAt: T0,
    version: 0,
    ...patch,
  };
}

beforeEach(async () => {
  await clearFirestore();
});

describe("admin Firestore", () => {
  it("can be configured from another module copy (route vs page bundles) without throwing", async () => {
    const first = db();
    await first.collection("cases").limit(1).get(); // 첫 사용 이후에는 settings()를 다시 부를 수 없다
    vi.resetModules();
    const copy = await import("@/server/firebase-admin");
    expect(copy.getAdminDb()).toBe(first);
  });
});

describe("cases repository", () => {
  beforeEach(async () => {
    await seedCase("case-a", { sortOrder: 2 }, "APPROVED");
    await seedCase("case-b", { sortOrder: 1, genre: "crime" }, "APPROVED");
    await seedCase("case-hidden", { published: false, sortOrder: 0 }, "DRAFT");
    await seedCase("case-broken", { title: "", sortOrder: 3 });
  });

  it("lists only published, valid cases in sort order", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const cases = await listPublishedCases();
    expect(cases.map((c) => c.id)).toEqual(["case-b", "case-a"]);
    expect(log).toHaveBeenCalledWith(expect.stringContaining("case-broken"), expect.any(String));
    log.mockRestore();
  });

  it("filters by genre and difficulty", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect((await listPublishedCases({ genre: "crime" })).map((c) => c.id)).toEqual(["case-b"]);
    expect(await listPublishedCases({ difficulty: "hard" })).toEqual([]);
  });

  it("hides unpublished, missing, and malformed ids identically", async () => {
    expect(await getPublishedCase("case-hidden")).toBeNull();
    expect(await getPublishedCase("nope")).toBeNull();
    expect(await getPublishedCase("../caseSecrets/case-a")).toBeNull();
  });

  it("returns public fields only — never the secret", async () => {
    await db().doc("cases/case-a").update({ solution: "SECRET_SOLUTION_TEXT" }); // 잘못 섞인 필드
    const found = await getPublishedCase("case-a");
    expect(found?.contentVersion).toBe(1);
    expect(JSON.stringify(found?.summary)).not.toContain("SECRET_SOLUTION_TEXT");
  });

  it("reads the pinned secret version server-side with dates converted", async () => {
    await db().doc("caseSecrets/case-a/versions/1").update({ "validation.reviewedAt": T0 });
    const secret = await getCaseSecret("case-a", 1);
    expect(secret?.solution).toBe("SECRET_SOLUTION_TEXT");
    expect(secret?.validation.reviewedAt).toEqual(T0);
    expect(await getCaseSecret("case-a", 2)).toBeNull();
  });

  it("publish gate: only APPROVED content can be published", async () => {
    await expect(setCasePublished("case-hidden", true)).rejects.toBeInstanceOf(PublishGateError);
    expect((await db().doc("cases/case-hidden").get()).get("published")).toBe(false);

    await db()
      .doc("caseSecrets/case-hidden/versions/1")
      .update({ "validation.status": "APPROVED" });
    await setCasePublished("case-hidden", true);
    expect((await getPublishedCase("case-hidden"))?.summary.id).toBe("case-hidden");

    await setCasePublished("case-hidden", false);
    expect(await getPublishedCase("case-hidden")).toBeNull();
  });

  it("publish gate: a case without a secret cannot be published", async () => {
    await seedCase("case-nosecret", { published: false });
    await expect(setCasePublished("case-nosecret", true)).rejects.toThrow(/has no secret/);
  });

  it("publish gate: a malformed case document is refused", async () => {
    await expect(setCasePublished("case-broken", true)).rejects.toMatchObject({
      code: "INTERNAL",
      reason: expect.stringContaining("invalid document cases/case-broken"),
    });
  });
});

describe("sessions repository", () => {
  beforeEach(async () => {
    await db().doc("gameSessions/s-alice").set(sessionDoc("alice"));
    await db()
      .doc("gameSessions/s-alice-old")
      .set(sessionDoc("alice", { lastActivityAt: new Date(T0.getTime() - 1000) }));
    await db().doc("gameSessions/s-bob").set(sessionDoc("bob"));
  });

  it("returns the owner's session", async () => {
    const s = await getOwnedSession("s-alice", "alice", T0);
    expect(s).toMatchObject({ id: "s-alice", status: "IN_PROGRESS", startedAt: T0 });
  });

  it.each([
    ["another user's session", "s-bob", "alice"],
    ["a missing session", "s-missing", "alice"],
    ["a malformed id", "../users/alice", "alice"],
  ])("hides %s as NOT_FOUND", async (_label, id, uid) => {
    await expect(getOwnedSession(id, uid, T0)).rejects.toMatchObject({
      code: "NOT_FOUND",
      status: 404,
    });
  });

  it("lists only the owner's sessions, most recent first", async () => {
    const list = await listOwnedSessions("alice", T0);
    expect(list.map((s) => s.id)).toEqual(["s-alice", "s-alice-old"]);
  });

  it("reflects expiry on read", async () => {
    const s = await getOwnedSession("s-alice", "alice", new Date(T0.getTime() + SESSION_EXPIRY_MS));
    expect(s.status).toBe("EXPIRED");
  });

  it("public session view omits internal fields", async () => {
    await db()
      .doc("gameSessions/s-alice")
      .update({ inFlight: { requestId: "req-12345678", kind: "question", expiresAt: T0 } });
    const view = toPublicSession(await getOwnedSession("s-alice", "alice", T0));
    expect(view).not.toHaveProperty("userId");
    expect(view).not.toHaveProperty("inFlight");
    expect(view).not.toHaveProperty("version");
    expect(view.startedAt).toBe(T0.toISOString());
  });

  it("transactional update bumps version and survives concurrent writers", async () => {
    const bump = () =>
      db().runTransaction((tx) =>
        updateOwnedSessionInTx(tx, "s-alice", "alice", (cur) => ({
          questionCount: cur.questionCount + 1,
        })),
      );
    await Promise.all([bump(), bump(), bump()]);
    const s = await getOwnedSession("s-alice", "alice", T0);
    expect(s.questionCount).toBe(3);
    expect(s.version).toBe(3);
  });

  it("transactional update rejects other users and invalid states without writing", async () => {
    await expect(
      db().runTransaction((tx) =>
        updateOwnedSessionInTx(tx, "s-bob", "alice", () => ({ hintLevel: 1 })),
      ),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(
      db().runTransaction((tx) =>
        updateOwnedSessionInTx(tx, "s-alice", "alice", () => ({ questionCount: 41 })),
      ),
    ).rejects.toThrow();
    const s = await getOwnedSession("s-alice", "alice", T0);
    expect(s).toMatchObject({ questionCount: 0, version: 0 });
  });

  it("clearing an optional field removes it", async () => {
    await db()
      .doc("gameSessions/s-alice")
      .update({ inFlight: { requestId: "req-12345678", kind: "question", expiresAt: T0 } });
    await db().runTransaction((tx) =>
      updateOwnedSessionInTx(tx, "s-alice", "alice", () => ({ inFlight: undefined })),
    );
    expect((await db().doc("gameSessions/s-alice").get()).get("inFlight")).toBeUndefined();
  });
});
