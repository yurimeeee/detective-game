import "server-only";

import type { Firestore, Transaction } from "firebase-admin/firestore";

import { applyExpiry } from "@/domain/session-machine";
import { getAdminDb } from "@/server/firebase-admin";
import { ApiError } from "@/server/http/api-error";
import { COLLECTIONS, parseSnapshot } from "@/server/repos/firestore-utils";
import { GameSessionDocSchema, type GameSessionDoc } from "@/server/schemas/session-docs";
import { PublicSessionSchema, type PublicSession } from "@/shared/game";
import { DocIdSchema } from "@/shared/ids";

export type OwnedSession = GameSessionDoc & { id: string };

const LIST_LIMIT = 50;

export function sessionRef(sessionId: string, db: Firestore = getAdminDb()) {
  return db.collection(COLLECTIONS.sessions).doc(sessionId);
}

/**
 * 본인 세션만 반환한다. 없음·타인 소유·잘못된 ID는 모두 NOT_FOUND(존재 여부 비노출).
 * 만료는 조회 시점 기준으로 반영된 상태를 돌려준다(저장은 다음 쓰기에서).
 */
export async function getOwnedSession(
  sessionId: string,
  uid: string,
  now: Date = new Date(),
  db: Firestore = getAdminDb(),
): Promise<OwnedSession> {
  if (!DocIdSchema.safeParse(sessionId).success)
    throw new ApiError("NOT_FOUND", undefined, "invalid session id");
  const snap = await sessionRef(sessionId, db).get();
  if (!snap.exists) throw new ApiError("NOT_FOUND", undefined, "session missing");
  const doc = parseSnapshot(GameSessionDocSchema, snap);
  if (doc.userId !== uid)
    throw new ApiError("NOT_FOUND", undefined, "session owned by another user");
  return { ...applyExpiry(doc, now), id: snap.id };
}

export async function listOwnedSessions(
  uid: string,
  now: Date = new Date(),
  db: Firestore = getAdminDb(),
): Promise<OwnedSession[]> {
  const snap = await db
    .collection(COLLECTIONS.sessions)
    .where("userId", "==", uid)
    .orderBy("lastActivityAt", "desc")
    .limit(LIST_LIMIT)
    .get();
  return snap.docs.map((d) => ({
    ...applyExpiry(parseSnapshot(GameSessionDocSchema, d), now),
    id: d.id,
  }));
}

/**
 * 트랜잭션 안에서 세션을 읽어 소유권·버전을 확인한 뒤 갱신한다.
 * 동시 요청이 먼저 쓰면 version이 달라져 CONFLICT가 된다.
 */
export async function updateOwnedSessionInTx(
  tx: Transaction,
  sessionId: string,
  uid: string,
  update: (current: GameSessionDoc) => Partial<GameSessionDoc>,
  db: Firestore = getAdminDb(),
): Promise<GameSessionDoc> {
  const ref = sessionRef(sessionId, db);
  const snap = await tx.get(ref);
  if (!snap.exists) throw new ApiError("NOT_FOUND", undefined, "session missing");
  const current = parseSnapshot(GameSessionDocSchema, snap);
  if (current.userId !== uid)
    throw new ApiError("NOT_FOUND", undefined, "session owned by another user");

  const patch = update(current);
  const next = GameSessionDocSchema.parse({ ...current, ...patch, version: current.version + 1 });
  tx.set(ref, next);
  return next;
}

/** 공개 세션 뷰. userId·inFlight·version 등 내부 필드는 제외된다. */
export function toPublicSession(session: OwnedSession): PublicSession {
  return PublicSessionSchema.parse({
    id: session.id,
    caseId: session.caseId,
    status: session.status,
    questionCount: session.questionCount,
    hintLevel: session.hintLevel,
    attemptCount: session.attemptCount,
    startedAt: session.startedAt.toISOString(),
    lastActivityAt: session.lastActivityAt.toISOString(),
    completedAt: session.completedAt?.toISOString(),
  });
}
