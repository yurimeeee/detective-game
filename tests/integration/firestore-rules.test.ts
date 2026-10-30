import { readFileSync } from "node:fs";
import path from "node:path";

import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from "@firebase/rules-unit-testing";
import { collection, deleteDoc, doc, getDoc, getDocs, setDoc, updateDoc } from "firebase/firestore";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { getAdminDb } from "@/server/firebase-admin";
import { COLLECTIONS } from "@/server/repos/firestore-utils";

import { PROJECT_ID } from "./helpers";

// ADR-003: 클라이언트는 어떤 경로도 읽거나 쓸 수 없다. 서버(Admin SDK)만 접근한다.
const PATHS = [
  "cases/case-a",
  "caseSecrets/case-a/versions/1",
  "users/alice",
  "users/alice/activeSessions/case-a",
  "gameSessions/session-a",
  "gameSessions/session-a/questions/q1",
  "gameSessions/session-a/attempts/a1",
  "gameSessions/session-a/notes/main",
  "gameSessions/session-a/requests/r1",
  "rateLimits/alice_2026103007",
  "feedback/session-a_r1",
  "anything/else",
];

let env: RulesTestEnvironment;

beforeAll(async () => {
  const [host, port] = (process.env.FIRESTORE_EMULATOR_HOST ?? "127.0.0.1:8080").split(":");
  env = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: {
      host,
      port: Number(port),
      rules: readFileSync(path.resolve(__dirname, "../../firestore.rules"), "utf8"),
    },
  });
  await env.withSecurityRulesDisabled(async (ctx) => {
    for (const p of PATHS) {
      await setDoc(doc(ctx.firestore(), p), { userId: "alice", published: true, seeded: true });
    }
  });
});

afterAll(async () => {
  await env?.cleanup();
});

const contexts = {
  unauthenticated: () => env.unauthenticatedContext().firestore(),
  "owner (alice)": () => env.authenticatedContext("alice").firestore(),
  "anonymous other user": () =>
    env
      .authenticatedContext("mallory", { firebase: { sign_in_provider: "anonymous" } })
      .firestore(),
};

describe.each(Object.entries(contexts))("Firestore rules — %s", (_name, getDb) => {
  it.each(PATHS)("denies read of %s", async (p) => {
    await assertFails(getDoc(doc(getDb(), p)));
  });

  it.each(PATHS)("denies create/update/delete of %s", async (p) => {
    const db = getDb();
    await assertFails(setDoc(doc(db, `${p}-new`), { x: 1 }));
    await assertFails(updateDoc(doc(db, p), { x: 1 }));
    await assertFails(deleteDoc(doc(db, p)));
  });

  it.each(["cases", "caseSecrets", "gameSessions", "users", "rateLimits", "anything"])(
    "denies listing %s",
    async (c) => {
      await assertFails(getDocs(collection(getDb(), c)));
    },
  );
});

describe("rules coverage", () => {
  it("tests a path in every collection the server uses", () => {
    const segments = new Set(PATHS.flatMap((p) => p.split("/")));
    expect(Object.values(COLLECTIONS).filter((name) => !segments.has(name))).toEqual([]);
  });
});

describe("server access via Admin SDK", () => {
  it("bypasses rules for server-side reads and writes", async () => {
    const db = getAdminDb();
    await assertSucceeds(db.doc("users/server-check").set({ ok: true }));
    const snap = await db.doc("cases/case-a").get();
    if (!snap.exists) throw new Error("seeded document not visible to Admin SDK");
    await db.doc("users/server-check").delete();
  });
});
