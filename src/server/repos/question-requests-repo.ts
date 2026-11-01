import "server-only";

import type { Firestore } from "firebase-admin/firestore";

import { applyQuestionAnswered, checkCanAsk } from "@/domain/session-machine";
import { getAdminDb } from "@/server/firebase-admin";
import { ApiError } from "@/server/http/api-error";
import { COLLECTIONS, parseSnapshot } from "@/server/repos/firestore-utils";
import { acquireLeaseInTx } from "@/server/repos/lease";
import {
  contentFingerprint,
  readOwnedSession,
  requestRef,
  sessionRef,
  toPublicQuestion,
  type OwnedSession,
} from "@/server/repos/sessions-repo";
import {
  GameSessionDocSchema,
  QuestionDocSchema,
  RequestDocSchema,
  type RequestDoc,
} from "@/server/schemas/session-docs";
import {
  AskQuestionResponseSchema,
  verdictMessage,
  type AskQuestionResponse,
  type Verdict,
} from "@/shared/game";
import { DocIdSchema } from "@/shared/ids";

/** 예약 유효 시간. 판정 호출의 최악 시간(재시도 포함)보다 길어야 한다. 서버가 죽으면 이후 요청이 회수한다. */
export const QUESTION_LEASE_MS = 60_000;

const TERMINAL_MESSAGE = "이미 끝난 사건입니다.";
const LIMIT_MESSAGE = "질문 횟수를 모두 사용했습니다. 힌트나 추리 제출을 이용하세요.";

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
  const fingerprint = contentFingerprint(question);

  return db.runTransaction(async (tx): Promise<QuestionReservation> => {
    const [sessionSnap, requestSnap] = await tx.getAll(
      sessionRef(sessionId, db),
      requestRef(sessionId, requestId, db),
    );
    const session = readOwnedSession(sessionSnap, uid);

    const existing = requestSnap.exists ? parseSnapshot(RequestDocSchema, requestSnap) : undefined;
    if (existing && (existing.kind !== "question" || existing.fingerprint !== fingerprint)) {
      throw new ApiError("INVALID_ARGUMENT", undefined, "requestId reused for different content");
    }
    if (existing?.status === "DONE") return { kind: "cached", response: cachedResponse(existing) };

    const allowed = checkCanAsk(session, now);
    if (!allowed.ok) throw cannotAskError(allowed.error);

    const next = await acquireLeaseInTx(tx, {
      sessionId,
      session,
      requestId,
      kind: "question",
      fingerprint,
      existing,
      leaseMs: QUESTION_LEASE_MS,
      now,
      db,
    });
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
  result: { verdict: Verdict; clueId?: string; statement?: string },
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
        message: verdictMessage(result.verdict, result.statement),
        ...(result.clueId ? { clueId: result.clueId } : {}),
        createdAt: now,
      });
      const publicQuestion = toPublicQuestion(requestId, doc);
      const response = AskQuestionResponseSchema.parse({
        verdict: doc.verdict,
        message: doc.message,
        isKeyClue: publicQuestion.isKeyClue,
        questionCount: applied.value.questionCount,
        hintLevel: applied.value.hintLevel,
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
