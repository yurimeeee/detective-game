import "server-only";

import { createHash } from "node:crypto";

import type { DocumentSnapshot, Firestore, Transaction } from "firebase-admin/firestore";

import { applyExpiry } from "@/domain/session-machine";
import { getAdminDb } from "@/server/firebase-admin";
import { ApiError } from "@/server/http/api-error";
import { COLLECTIONS, parseSnapshot } from "@/server/repos/firestore-utils";
import { CaseDocSchema } from "@/server/schemas/case-docs";
import {
  ActiveSessionPointerSchema,
  GameSessionDocSchema,
  QuestionDocSchema,
  type GameSessionDoc,
  type QuestionDoc,
} from "@/server/schemas/session-docs";
import {
  PublicQuestionSchema,
  PublicSessionSchema,
  QUESTION_PAGE_SIZE,
  SessionRecordSchema,
  type PublicQuestion,
  type PublicSession,
  type QuestionPage,
  type SessionRecord,
} from "@/shared/game";
import { CaseIdSchema, DocIdSchema } from "@/shared/ids";

export type OwnedSession = GameSessionDoc & { id: string };

const LIST_LIMIT = 50;

export function sessionRef(sessionId: string, db: Firestore = getAdminDb()) {
  return db.collection(COLLECTIONS.sessions).doc(sessionId);
}

export function requestRef(sessionId: string, requestId: string, db: Firestore = getAdminDb()) {
  return sessionRef(sessionId, db).collection(COLLECTIONS.requests).doc(requestId);
}

/** 멱등 요청의 내용 지문. 같은 requestId로 다른 내용을 보내면 거부하는 데 쓴다. */
export function contentFingerprint(content: string): string {
  return createHash("sha256").update(content).digest("hex");
}

/** 트랜잭션에서 읽은 세션 문서의 존재·소유권을 확인한다. 없음과 타인 소유는 구분하지 않는다. */
export function readOwnedSession(snap: DocumentSnapshot, uid: string): GameSessionDoc {
  if (!snap.exists) throw new ApiError("NOT_FOUND", undefined, "session missing");
  const session = parseSnapshot(GameSessionDocSchema, snap);
  if (session.userId !== uid)
    throw new ApiError("NOT_FOUND", undefined, "session owned by another user");
  return session;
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
    earlyHintCount: session.earlyHintCount,
    attemptCount: session.attemptCount,
    startedAt: session.startedAt.toISOString(),
    lastActivityAt: session.lastActivityAt.toISOString(),
    completedAt: session.completedAt?.toISOString(),
  });
}

const UNKNOWN_CASE_TITLE = "알 수 없는 사건";

/** 내 기록 목록. 사건이 비공개로 바뀌어도 이미 플레이한 기록의 제목은 보여 준다. */
export async function toSessionRecords(
  sessions: OwnedSession[],
  db: Firestore = getAdminDb(),
): Promise<SessionRecord[]> {
  const caseIds = [...new Set(sessions.map((s) => s.caseId))];
  const snaps = caseIds.length
    ? await db.getAll(...caseIds.map((id) => db.collection(COLLECTIONS.cases).doc(id)))
    : [];
  const titles = new Map(
    snaps
      .filter((snap) => snap.exists)
      .map((snap) => [snap.id, parseSnapshot(CaseDocSchema, snap).title]),
  );
  return sessions.map((session) =>
    SessionRecordSchema.parse({
      ...toPublicSession(session),
      caseTitle: titles.get(session.caseId) ?? UNKNOWN_CASE_TITLE,
      score: session.score ?? null,
    }),
  );
}

export function activePointerRef(uid: string, caseId: string, db: Firestore = getAdminDb()) {
  return db
    .collection(COLLECTIONS.users)
    .doc(uid)
    .collection(COLLECTIONS.activeSessions)
    .doc(caseId);
}

const CASE_NOT_FOUND = "사건을 찾을 수 없습니다.";

/**
 * 사건을 시작하거나, 같은 사건의 진행 중 세션이 있으면 그것을 돌려준다(ADR-019).
 * 포인터 문서를 트랜잭션에서 읽고 쓰므로 동시 요청(더블 클릭, 여러 탭)도 세션 하나로 수렴한다.
 * 가리키던 세션이 만료됐으면 EXPIRED로 저장한 뒤 새 세션을 만든다.
 */
export async function startOrResumeSession(
  uid: string,
  caseId: string,
  now: Date = new Date(),
  db: Firestore = getAdminDb(),
): Promise<{ session: OwnedSession; resumed: boolean }> {
  if (!CaseIdSchema.safeParse(caseId).success) {
    throw new ApiError("NOT_FOUND", CASE_NOT_FOUND, "invalid case id");
  }
  const pointerRef = activePointerRef(uid, caseId, db);
  const caseRef = db.collection(COLLECTIONS.cases).doc(caseId);
  const userRef = db.collection(COLLECTIONS.users).doc(uid);

  return db.runTransaction(async (tx) => {
    // 트랜잭션 규칙: 모든 읽기를 쓰기보다 먼저 한다.
    const [pointerSnap, caseSnap, userSnap] = await tx.getAll(pointerRef, caseRef, userRef);

    let expired: { ref: ReturnType<typeof sessionRef>; doc: GameSessionDoc } | undefined;
    if (pointerSnap.exists) {
      const pointer = parseSnapshot(ActiveSessionPointerSchema, pointerSnap);
      const ref = sessionRef(pointer.sessionId, db);
      const snap = await tx.get(ref);
      if (snap.exists) {
        const stored = parseSnapshot(GameSessionDocSchema, snap);
        const current = applyExpiry(stored, now);
        if (current.userId === uid && current.status === "IN_PROGRESS") {
          return { session: { ...current, id: snap.id }, resumed: true };
        }
        if (stored.status === "IN_PROGRESS" && current.status === "EXPIRED") {
          expired = { ref, doc: { ...current, version: stored.version + 1 } };
        }
      }
    }

    if (!caseSnap.exists) throw new ApiError("NOT_FOUND", CASE_NOT_FOUND, "case missing");
    const caseDoc = parseSnapshot(CaseDocSchema, caseSnap);
    if (!caseDoc.published) throw new ApiError("NOT_FOUND", CASE_NOT_FOUND, "case unpublished");
    const secretSnap = await tx.get(
      db
        .collection(COLLECTIONS.caseSecrets)
        .doc(caseId)
        .collection(COLLECTIONS.caseSecretVersions)
        .doc(String(caseDoc.contentVersion)),
    );
    if (!secretSnap.exists) {
      throw new ApiError(
        "UNAVAILABLE",
        undefined,
        `case ${caseId} v${caseDoc.contentVersion} has no secret`,
      );
    }

    if (expired) tx.set(expired.ref, GameSessionDocSchema.parse(expired.doc));
    const ref = db.collection(COLLECTIONS.sessions).doc();
    const session = GameSessionDocSchema.parse({
      userId: uid,
      caseId,
      // 시작 시점의 콘텐츠 버전을 고정한다. 이후 사건이 수정돼도 이 세션의 정답은 바뀌지 않는다.
      caseVersion: caseDoc.contentVersion,
      status: "IN_PROGRESS",
      questionCount: 0,
      hintLevel: 0,
      earlyHintCount: 0,
      attemptCount: 0,
      startedAt: now,
      lastActivityAt: now,
      version: 0,
    } satisfies GameSessionDoc);
    tx.create(ref, session);
    tx.set(pointerRef, { sessionId: ref.id, createdAt: now });
    tx.set(
      userRef,
      userSnap.exists ? { lastPlayedAt: now } : { createdAt: now, lastPlayedAt: now },
      { merge: true },
    );
    return { session: { ...session, id: ref.id }, resumed: false };
  });
}

/** 사건의 진행 중 세션(만료 반영). 없으면 null. */
export async function getActiveSession(
  uid: string,
  caseId: string,
  now: Date = new Date(),
  db: Firestore = getAdminDb(),
): Promise<OwnedSession | null> {
  if (!CaseIdSchema.safeParse(caseId).success) return null;
  const pointerSnap = await activePointerRef(uid, caseId, db).get();
  if (!pointerSnap.exists) return null;
  const { sessionId } = parseSnapshot(ActiveSessionPointerSchema, pointerSnap);
  try {
    const session = await getOwnedSession(sessionId, uid, now, db);
    return session.status === "IN_PROGRESS" ? session : null;
  } catch (error) {
    if (error instanceof ApiError && error.code === "NOT_FOUND") return null;
    throw error;
  }
}

export function toPublicQuestion(id: string, doc: QuestionDoc): PublicQuestion {
  return PublicQuestionSchema.parse({
    id,
    text: doc.text,
    verdict: doc.verdict,
    message: doc.message,
    // 단서 ID 자체는 내보내지 않는다(ADR-007).
    isKeyClue: Boolean(doc.clueId),
    createdAt: doc.createdAt.toISOString(),
  });
}

/**
 * 질문 기록을 최신 쪽부터 페이지 단위로 읽는다. 반환 목록은 화면 표시 순서(오래된 것 → 최신).
 * 호출자는 세션 소유권을 먼저 확인해야 한다. 커서는 이 세션의 질문 ID여야 한다.
 */
export async function listSessionQuestions(
  sessionId: string,
  { cursor, limit = QUESTION_PAGE_SIZE }: { cursor?: string; limit?: number } = {},
  db: Firestore = getAdminDb(),
): Promise<QuestionPage> {
  const col = sessionRef(sessionId, db).collection(COLLECTIONS.questions);
  let query = col.orderBy("createdAt", "desc");
  if (cursor !== undefined) {
    const invalid = new ApiError("INVALID_ARGUMENT", "잘못된 페이지 요청입니다.", "bad cursor");
    if (!DocIdSchema.safeParse(cursor).success) throw invalid;
    const cursorSnap = await col.doc(cursor).get();
    if (!cursorSnap.exists) throw invalid;
    query = query.startAfter(cursorSnap);
  }
  const snap = await query.limit(limit + 1).get();
  const docs = snap.docs.slice(0, limit);
  return {
    questions: docs
      .map((d) => toPublicQuestion(d.id, parseSnapshot(QuestionDocSchema, d)))
      .reverse(),
    nextCursor: snap.docs.length > limit ? docs.at(-1)?.id : undefined,
  };
}
