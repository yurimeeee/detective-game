import "server-only";

import type { Firestore } from "firebase-admin/firestore";

import { applyAttemptGraded, applyGiveUp, checkCanSubmit } from "@/domain/session-machine";
import { attemptFeedback, type ScoreOutcome } from "@/domain/scoring";
import { getAdminDb } from "@/server/firebase-admin";
import { ApiError } from "@/server/http/api-error";
import { COLLECTIONS, parseSnapshot } from "@/server/repos/firestore-utils";
import { acquireLeaseInTx } from "@/server/repos/lease";
import {
  contentFingerprint,
  readOwnedSession,
  requestRef,
  sessionRef,
  toPublicSession,
  type OwnedSession,
} from "@/server/repos/sessions-repo";
import {
  AttemptDocSchema,
  GameSessionDocSchema,
  RequestDocSchema,
  type CriterionResult,
  type RequestDoc,
} from "@/server/schemas/session-docs";
import {
  GiveUpResponseSchema,
  isTerminalStatus,
  SubmitAnswerResponseSchema,
  SUBMIT_ATTEMPT_LIMIT,
  type GiveUpResponse,
  type SubmitAnswerResponse,
} from "@/shared/game";
import { DocIdSchema } from "@/shared/ids";

/** 채점 호출의 최악 시간(시도당 45초 × 2 + 재시도 대기)보다 길어야 한다. */
export const SUBMIT_LEASE_MS = 120_000;

const TERMINAL_MESSAGE = "이미 끝난 사건입니다.";
const EXHAUSTED_MESSAGE = "제출 기회를 모두 사용했습니다.";

function cannotSubmitError(reason: string): ApiError {
  return new ApiError(
    "CONFLICT",
    reason === "ATTEMPTS_EXHAUSTED" ? EXHAUSTED_MESSAGE : TERMINAL_MESSAGE,
    `cannot submit: ${reason}`,
  );
}

const sameRequestError = () =>
  new ApiError("INVALID_ARGUMENT", undefined, "requestId reused for different content");

export type SubmitReservation =
  { kind: "cached"; response: SubmitAnswerResponse } | { kind: "reserved"; session: OwnedSession };

/** 짧은 트랜잭션으로 채점 자리를 예약한다. 채점 호출은 이 트랜잭션 밖에서 한다. */
export async function reserveSubmit(
  sessionId: string,
  uid: string,
  requestId: string,
  answer: string,
  now: Date = new Date(),
  db: Firestore = getAdminDb(),
): Promise<SubmitReservation> {
  if (!DocIdSchema.safeParse(sessionId).success)
    throw new ApiError("NOT_FOUND", undefined, "invalid session id");
  const fingerprint = contentFingerprint(answer);

  return db.runTransaction(async (tx): Promise<SubmitReservation> => {
    const [sessionSnap, requestSnap] = await tx.getAll(
      sessionRef(sessionId, db),
      requestRef(sessionId, requestId, db),
    );
    const session = readOwnedSession(sessionSnap, uid);

    const existing = requestSnap.exists ? parseSnapshot(RequestDocSchema, requestSnap) : undefined;
    if (existing && (existing.kind !== "submit" || existing.fingerprint !== fingerprint)) {
      throw sameRequestError();
    }
    if (existing?.status === "DONE") {
      return { kind: "cached", response: SubmitAnswerResponseSchema.parse(existing.response) };
    }

    const allowed = checkCanSubmit(session, now);
    if (!allowed.ok) throw cannotSubmitError(allowed.error);

    const next = await acquireLeaseInTx(tx, {
      sessionId,
      session,
      requestId,
      kind: "submit",
      fingerprint,
      existing,
      leaseMs: SUBMIT_LEASE_MS,
      now,
      db,
    });
    return { kind: "reserved", session: { ...next, id: sessionId } };
  });
}

/**
 * 채점 결과를 저장한다. 예약이 아직 이 요청의 것일 때만 시도 횟수를 늘리고 상태를 전이한다.
 * 시도 문서 ID를 requestId로 고정해 같은 요청이 두 번 저장되지 않게 한다.
 */
export async function confirmSubmit(
  sessionId: string,
  uid: string,
  requestId: string,
  answer: string,
  grade: { criteriaResults: CriterionResult[]; outcome: ScoreOutcome },
  now: Date = new Date(),
  db: Firestore = getAdminDb(),
): Promise<SubmitAnswerResponse> {
  const ref = sessionRef(sessionId, db);
  const reqRef = requestRef(sessionId, requestId, db);
  const attemptRef = ref.collection(COLLECTIONS.attempts).doc(requestId);
  const { score, passed, missingRequired } = grade.outcome;

  const outcome = await db.runTransaction(
    async (tx): Promise<SubmitAnswerResponse | { rejected: string }> => {
      const [sessionSnap, requestSnap] = await tx.getAll(ref, reqRef);
      const session = readOwnedSession(sessionSnap, uid);
      const request = parseSnapshot(RequestDocSchema, requestSnap);

      if (request.status === "DONE") return SubmitAnswerResponseSchema.parse(request.response);
      if (session.inFlight?.requestId !== requestId) {
        throw new ApiError(
          "CONFLICT",
          isTerminalStatus(session.status) ? TERMINAL_MESSAGE : undefined,
          "lease lost before confirm",
        );
      }

      const applied = applyAttemptGraded(session, { score, passed }, now);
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

      const { status, attemptCount } = applied.value;
      const feedback = attemptFeedback({ passed, missingRequired, status });
      const response = SubmitAnswerResponseSchema.parse({
        score,
        isCorrect: passed,
        feedback,
        attemptsRemaining: SUBMIT_ATTEMPT_LIMIT - attemptCount,
        status,
      });
      tx.set(
        ref,
        GameSessionDocSchema.parse({
          ...applied.value,
          inFlight: undefined,
          version: session.version + 1,
        }),
      );
      tx.create(
        attemptRef,
        AttemptDocSchema.parse({
          requestId,
          answer,
          criteriaResults: grade.criteriaResults,
          score,
          passed,
          feedback,
          createdAt: now,
        }),
      );
      tx.update(reqRef, { status: "DONE", response, updatedAt: now });
      return response;
    },
  );

  if ("rejected" in outcome) throw cannotSubmitError(outcome.rejected);
  return outcome;
}

/**
 * 명시적 포기. 진행 중인 AI 호출이 있으면 예약을 빼앗아 그 결과가 저장되지 않게 한다
 * (호출 쪽 확정은 예약이 없어 거부된다).
 */
export async function giveUpSession(
  sessionId: string,
  uid: string,
  requestId: string,
  now: Date = new Date(),
  db: Firestore = getAdminDb(),
): Promise<GiveUpResponse> {
  if (!DocIdSchema.safeParse(sessionId).success)
    throw new ApiError("NOT_FOUND", undefined, "invalid session id");
  const ref = sessionRef(sessionId, db);
  const reqRef = requestRef(sessionId, requestId, db);

  return db.runTransaction(async (tx) => {
    const [sessionSnap, requestSnap] = await tx.getAll(ref, reqRef);
    const session = readOwnedSession(sessionSnap, uid);

    const existing = requestSnap.exists ? parseSnapshot(RequestDocSchema, requestSnap) : undefined;
    if (existing && existing.kind !== "give-up") throw sameRequestError();
    if (existing?.status === "DONE") return GiveUpResponseSchema.parse(existing.response);

    const applied = applyGiveUp(session, now);
    if (!applied.ok) throw new ApiError("CONFLICT", TERMINAL_MESSAGE, `give up: ${applied.error}`);

    const stale = session.inFlight;
    if (stale) {
      const staleRef = requestRef(sessionId, stale.requestId, db);
      const staleSnap = await tx.get(staleRef);
      if (staleSnap.exists) tx.update(staleRef, { status: "FAILED", updatedAt: now });
    }

    const next = GameSessionDocSchema.parse({
      ...applied.value,
      inFlight: undefined,
      version: session.version + 1,
    });
    const response = GiveUpResponseSchema.parse({
      session: toPublicSession({ ...next, id: sessionId }),
    });
    tx.set(ref, next);
    tx.set(
      reqRef,
      RequestDocSchema.parse({
        kind: "give-up",
        status: "DONE",
        response,
        createdAt: now,
        updatedAt: now,
      } satisfies RequestDoc),
    );
    return response;
  });
}
