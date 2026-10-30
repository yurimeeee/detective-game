import "server-only";

import type { Firestore } from "firebase-admin/firestore";

import { getAdminDb } from "@/server/firebase-admin";
import { COLLECTIONS, parseSnapshot } from "@/server/repos/firestore-utils";
import { sessionRef } from "@/server/repos/sessions-repo";
import { NoteDocSchema } from "@/server/schemas/session-docs";

function noteRef(sessionId: string, db: Firestore) {
  return sessionRef(sessionId, db).collection(COLLECTIONS.notes).doc("main");
}

/** 호출자는 세션 소유권을 먼저 확인해야 한다. 노트가 없으면 빈 내용. */
export async function getNote(
  sessionId: string,
  db: Firestore = getAdminDb(),
): Promise<{ body: string; updatedAt: string | null }> {
  const snap = await noteRef(sessionId, db).get();
  if (!snap.exists) return { body: "", updatedAt: null };
  const note = parseSnapshot(NoteDocSchema, snap);
  return { body: note.body, updatedAt: note.updatedAt.toISOString() };
}

/**
 * 호출자는 세션 소유권을 먼저 확인해야 한다. 세션 문서는 건드리지 않는다:
 * 자동 저장이 판정·제출 트랜잭션과 경합하거나 만료 시간을 늘리지 않게 하기 위해서다(ADR-021).
 */
export async function saveNote(
  sessionId: string,
  body: string,
  now: Date = new Date(),
  db: Firestore = getAdminDb(),
): Promise<{ updatedAt: string }> {
  await noteRef(sessionId, db).set(NoteDocSchema.parse({ body, updatedAt: now }));
  return { updatedAt: now.toISOString() };
}
