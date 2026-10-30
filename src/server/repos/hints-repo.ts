import "server-only";

import type { Firestore } from "firebase-admin/firestore";

import { applyHintRevealed } from "@/domain/session-machine";
import { getAdminDb } from "@/server/firebase-admin";
import { ApiError } from "@/server/http/api-error";
import { caseSecretRef, getCaseSecret } from "@/server/repos/cases-repo";
import { parseSnapshot } from "@/server/repos/firestore-utils";
import {
  contentFingerprint,
  readOwnedSession,
  requestRef,
  sessionRef,
  type OwnedSession,
} from "@/server/repos/sessions-repo";
import { CaseSecretSchema } from "@/server/schemas/case-docs";
import {
  GameSessionDocSchema,
  RequestDocSchema,
  type RequestDoc,
} from "@/server/schemas/session-docs";
import { RevealHintResponseSchema, type PublicHint, type RevealHintResponse } from "@/shared/game";
import { DocIdSchema } from "@/shared/ids";

const STALE_LEVEL_MESSAGE = "힌트 단계가 달라졌습니다. 공개된 힌트를 확인해 주세요.";
const EXHAUSTED_MESSAGE = "힌트를 모두 공개했습니다.";
const TERMINAL_MESSAGE = "이미 끝난 사건입니다.";

/**
 * 다음 힌트를 원자적으로 공개한다. 네트워크 호출이 없으므로 트랜잭션 하나로 끝난다.
 * 레벨 검사·증가·응답 저장이 한 트랜잭션이라 동시 요청도 단계를 건너뛰거나 두 번 올리지 못한다.
 */
export async function revealHint(
  sessionId: string,
  uid: string,
  requestId: string,
  level: number,
  now: Date = new Date(),
  db: Firestore = getAdminDb(),
): Promise<RevealHintResponse> {
  if (!DocIdSchema.safeParse(sessionId).success)
    throw new ApiError("NOT_FOUND", undefined, "invalid session id");
  const ref = sessionRef(sessionId, db);
  const reqRef = requestRef(sessionId, requestId, db);
  const fingerprint = contentFingerprint(`hint:${level}`);

  return db.runTransaction(async (tx) => {
    const [sessionSnap, requestSnap] = await tx.getAll(ref, reqRef);
    const session = readOwnedSession(sessionSnap, uid);

    const existing = requestSnap.exists ? parseSnapshot(RequestDocSchema, requestSnap) : undefined;
    if (existing && (existing.kind !== "hint" || existing.fingerprint !== fingerprint)) {
      throw new ApiError("INVALID_ARGUMENT", undefined, "requestId reused for different content");
    }
    if (existing?.status === "DONE") return RevealHintResponseSchema.parse(existing.response);

    const applied = applyHintRevealed(session, now);
    if (!applied.ok) {
      throw new ApiError(
        "CONFLICT",
        applied.error === "HINTS_EXHAUSTED" ? EXHAUSTED_MESSAGE : TERMINAL_MESSAGE,
        `cannot reveal hint: ${applied.error}`,
      );
    }
    if (applied.value.hintLevel !== level) {
      throw new ApiError(
        "CONFLICT",
        STALE_LEVEL_MESSAGE,
        `hint level ${level} requested, next is ${applied.value.hintLevel}`,
      );
    }

    const secretSnap = await tx.get(caseSecretRef(session.caseId, session.caseVersion, db));
    if (!secretSnap.exists) {
      throw new ApiError(
        "UNAVAILABLE",
        undefined,
        `case ${session.caseId} v${session.caseVersion} has no secret`,
      );
    }
    const secret = parseSnapshot(CaseSecretSchema, secretSnap);
    const response = RevealHintResponseSchema.parse({
      hintLevel: level,
      hintText: secret.hints[level - 1],
    });

    tx.set(ref, GameSessionDocSchema.parse({ ...applied.value, version: session.version + 1 }));
    tx.set(
      reqRef,
      RequestDocSchema.parse({
        kind: "hint",
        status: "DONE",
        fingerprint,
        response,
        createdAt: now,
        updatedAt: now,
      } satisfies RequestDoc),
    );
    return response;
  });
}

/** 세션이 이미 공개한 힌트만 돌려준다. 호출자는 세션 소유권을 먼저 확인해야 한다. */
export async function getRevealedHints(
  session: OwnedSession,
  db: Firestore = getAdminDb(),
): Promise<PublicHint[]> {
  if (session.hintLevel === 0) return [];
  const secret = await getCaseSecret(session.caseId, session.caseVersion, db);
  if (!secret) {
    throw new ApiError(
      "UNAVAILABLE",
      undefined,
      `case ${session.caseId} v${session.caseVersion} has no secret`,
    );
  }
  return secret.hints
    .slice(0, session.hintLevel)
    .map((text, index) => ({ level: index + 1, text }));
}
