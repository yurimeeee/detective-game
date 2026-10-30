import "server-only";

import { createHash } from "node:crypto";

import type { DocumentSnapshot, Firestore } from "firebase-admin/firestore";

import { applyQuestionAnswered, checkCanAsk } from "@/domain/session-machine";
import { getAdminDb } from "@/server/firebase-admin";
import { ApiError } from "@/server/http/api-error";
import { COLLECTIONS, parseSnapshot } from "@/server/repos/firestore-utils";
import { sessionRef, toPublicQuestion, type OwnedSession } from "@/server/repos/sessions-repo";
import {
  GameSessionDocSchema,
  QuestionDocSchema,
  RequestDocSchema,
  type GameSessionDoc,
  type RequestDoc,
} from "@/server/schemas/session-docs";
import {
  AskQuestionResponseSchema,
  VERDICT_MESSAGES,
  type AskQuestionResponse,
  type Verdict,
} from "@/shared/game";
import { DocIdSchema } from "@/shared/ids";

/** 예약 유효 시간. 판정 호출의 최악 시간(재시도 포함)보다 길어야 한다. 서버가 죽으면 이후 요청이 회수한다. */
export const QUESTION_LEASE_MS = 60_000;

const TERMINAL_MESSAGE = "이미 끝난 사건입니다.";
const LIMIT_MESSAGE = "질문 횟수를 모두 사용했습니다. 힌트나 추리 제출을 이용하세요.";

function requestRef(sessionId: string, requestId: string, db: Firestore) {
  return sessionRef(sessionId, db).collection(COLLECTIONS.requests).doc(requestId);
}

function questionFingerprint(question: string): string {
  return createHash("sha256").update(question).digest("hex");
}

function readOwnedSession(snap: DocumentSnapshot, uid: string): GameSessionDoc {
  if (!snap.exists) throw new ApiError("NOT_FOUND", undefined, "session missing");
  const session = parseSnapshot(GameSessionDocSchema, snap);
  if (session.userId !== uid)
    throw new ApiError("NOT_FOUND", undefined, "session owned by another user");
  return session;
}

function cachedResponse(request: RequestDoc): AskQuestionResponse {
  return AskQuestionResponseSchema.parse(request.response);
}

function cannotAskError(reason: string): ApiError {
  return new ApiError(
    "CONFLICT",
    reason === "QUESTION_LIMIT_REACHED" ? LIMIT_MESSAGE : TERMINAL_MESSAGE,
    `cannot ask: ${reason}`,
  );
}

export type QuestionReservation =
  { kind: "cached"; response: AskQuestionResponse } | { kind: "reserved"; session: OwnedSession };

/**
 * 짧은 트랜잭션으로 세션의 판정 자리를 예약한다(불변조건 4·5). 네트워크 호출은 이 트랜잭션 밖에서 한다.
 * 이미 끝난 requestId는 저장된 응답을 돌려주고, 진행 중인 예약이 있으면 CONFLICT, 만료된 예약은 회수한다.
 */
export async function reserveQuestion(
  sessionId: string,
  uid: string,
  requestId: string,
  question: string,
  now: Date = new Date(),
  db: Firestore = getAdminDb(),
): Promise<QuestionReservation> {
  if (!DocIdSchema.safeParse(sessionId).success)
    throw new ApiError("NOT_FOUND", undefined, "invalid session id");
  const ref = sessionRef(sessionId, db);
  const reqRef = requestRef(sessionId, requestId, db);
  const fingerprint = questionFingerprint(question);

  return db.runTransaction(async (tx): Promise<QuestionReservation> => {
    const [sessionSnap, requestSnap] = await tx.getAll(ref, reqRef);
    const session = readOwnedSession(sessionSnap, uid);

    const existing = requestSnap.exists ? parseSnapshot(RequestDocSchema, requestSnap) : undefined;
    if (existing && (existing.kind !== "question" || existing.fingerprint !== fingerprint)) {
      throw new ApiError("INVALID_ARGUMENT", undefined, "requestId reused for different content");
    }
    if (existing?.status === "DONE") return { kind: "cached", response: cachedResponse(existing) };

    const allowed = checkCanAsk(session, now);
    if (!allowed.ok) throw cannotAskError(allowed.error);

    const lease = session.inFlight;
    if (lease && lease.expiresAt > now) {
      throw new ApiError("CONFLICT", undefined, "another request is in flight");
    }
    // 서버가 판정 도중 죽어 남은 예약을 회수한다. 질문 횟수는 확정 때만 늘어나므로 되돌릴 것이 없다.
    if (lease && lease.requestId !== requestId) {
      const staleRef = requestRef(sessionId, lease.requestId, db);
      const staleSnap = await tx.get(staleRef);
      if (staleSnap.exists) tx.update(staleRef, { status: "FAILED", updatedAt: now });
    }

    const next = GameSessionDocSchema.parse({
      ...session,
      inFlight: {
        requestId,
        kind: "question",
        expiresAt: new Date(now.getTime() + QUESTION_LEASE_MS),
      },
      version: session.version + 1,
    });
    tx.set(ref, next);
    tx.set(
      reqRef,
      RequestDocSchema.parse({
        kind: "question",
        status: "PENDING",
        fingerprint,
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
      } satisfies RequestDoc),
    );
    return { kind: "reserved", session: { ...next, id: sessionId } };
  });
}

/**
 * 판정 결과를 저장한다. 예약이 아직 이 요청의 것일 때만 확정하고 질문 횟수를 늘린다.
 * 그 사이 사건이 끝났으면 횟수를 늘리지 않고 예약만 푼다.
 */
export async function confirmQuestion(
  sessionId: string,
  uid: string,
  requestId: string,
  question: string,
  result: { verdict: Verdict; clueId?: string },
  now: Date = new Date(),
  db: Firestore = getAdminDb(),
): Promise<AskQuestionResponse> {
  const ref = sessionRef(sessionId, db);
  const reqRef = requestRef(sessionId, requestId, db);
  // 질문 ID를 requestId로 고정해 어떤 경우에도 같은 요청의 질문이 두 번 저장되지 않게 한다.
  const questionRef = ref.collection(COLLECTIONS.questions).doc(requestId);

  const outcome = await db.runTransaction(
    async (tx): Promise<AskQuestionResponse | { rejected: string }> => {
      const [sessionSnap, requestSnap] = await tx.getAll(ref, reqRef);
      const session = readOwnedSession(sessionSnap, uid);
      const request = parseSnapshot(RequestDocSchema, requestSnap);

      // 예약이 회수된 뒤 같은 requestId의 재시도가 먼저 끝난 경우
      if (request.status === "DONE") return cachedResponse(request);
      if (session.inFlight?.requestId !== requestId) {
        throw new ApiError("CONFLICT", undefined, "lease lost before confirm");
      }

      const applied = applyQuestionAnswered(session, now);
      if (!applied.ok) {
        tx.set(
          ref,
          GameSessionDocSchema.parse({
            ...session,
            inFlight: undefined,
            version: session.version + 1,
          }),
        );
        tx.update(reqRef, { status: "FAILED", updatedAt: now });
        return { rejected: applied.error };
      }

      const doc = QuestionDocSchema.parse({
        requestId,
        text: question,
        verdict: result.verdict,
        message: VERDICT_MESSAGES[result.verdict],
        ...(result.clueId ? { clueId: result.clueId } : {}),
        createdAt: now,
      });
      const publicQuestion = toPublicQuestion(requestId, doc);
      const response = AskQuestionResponseSchema.parse({
        verdict: doc.verdict,
        message: doc.message,
        isKeyClue: publicQuestion.isKeyClue,
        questionCount: applied.value.questionCount,
        question: publicQuestion,
      });

      tx.set(
        ref,
        GameSessionDocSchema.parse({
          ...applied.value,
          inFlight: undefined,
          version: session.version + 1,
        }),
      );
      tx.create(questionRef, doc);
      tx.update(reqRef, { status: "DONE", response, updatedAt: now });
      return response;
    },
  );

  if ("rejected" in outcome) throw cannotAskError(outcome.rejected);
  return outcome;
}

/** 판정 실패 시 예약을 푼다. 횟수는 그대로이고, 이 요청의 예약이 아니면 아무것도 하지 않는다. */
export async function releaseQuestion(
  sessionId: string,
  requestId: string,
  now: Date = new Date(),
  db: Firestore = getAdminDb(),
): Promise<void> {
  const ref = sessionRef(sessionId, db);
  const reqRef = requestRef(sessionId, requestId, db);
  await db.runTransaction(async (tx) => {
    const session = parseSnapshot(GameSessionDocSchema, await tx.get(ref));
    if (session.inFlight?.requestId !== requestId) return;
    tx.set(
      ref,
      GameSessionDocSchema.parse({
        ...session,
        inFlight: undefined,
        version: session.version + 1,
      }),
    );
    tx.update(reqRef, { status: "FAILED", updatedAt: now });
  });
}
