import "server-only";

import type { Firestore } from "firebase-admin/firestore";

import { canRevealSolution } from "@/domain/session-machine";
import { getAdminDb } from "@/server/firebase-admin";
import { ApiError } from "@/server/http/api-error";
import { getCaseSecret, getCaseSummaryForSession } from "@/server/repos/cases-repo";
import { COLLECTIONS, parseSnapshot } from "@/server/repos/firestore-utils";
import { sessionRef, toPublicSession, type OwnedSession } from "@/server/repos/sessions-repo";
import { AttemptDocSchema } from "@/server/schemas/session-docs";
import { SessionResultSchema, type SessionResult } from "@/shared/game";

const NOT_ENDED_MESSAGE = "사건이 끝난 뒤에 결과를 볼 수 있습니다.";

/**
 * 종료된 세션의 결과. 진상·루브릭·채점 근거는 이 함수로만 나간다(불변조건 6).
 * 호출자는 세션 소유권을 먼저 확인해야 한다.
 */
export async function getSessionResult(
  session: OwnedSession,
  now: Date = new Date(),
  db: Firestore = getAdminDb(),
): Promise<SessionResult> {
  if (!canRevealSolution(session, now)) {
    throw new ApiError("FORBIDDEN", NOT_ENDED_MESSAGE, "result requested before the session ended");
  }
  const [secret, caseSummary, attemptsSnap] = await Promise.all([
    getCaseSecret(session.caseId, session.caseVersion, db),
    getCaseSummaryForSession(session.caseId, db),
    sessionRef(session.id, db).collection(COLLECTIONS.attempts).orderBy("createdAt").get(),
  ]);
  if (!secret) {
    throw new ApiError(
      "UNAVAILABLE",
      undefined,
      `case ${session.caseId} v${session.caseVersion} has no secret`,
    );
  }

  return SessionResultSchema.parse({
    session: toPublicSession(session),
    case: caseSummary,
    score: session.score ?? null,
    isCorrect: session.status === "SOLVED",
    solution: secret.solution,
    attempts: attemptsSnap.docs.map((doc) => {
      const attempt = parseSnapshot(AttemptDocSchema, doc);
      return {
        id: doc.id,
        answer: attempt.answer,
        score: attempt.score,
        passed: attempt.passed,
        createdAt: attempt.createdAt.toISOString(),
        criteria: secret.scoringRubric.map((criterion) => {
          const result = attempt.criteriaResults.find((r) => r.criterionId === criterion.id);
          return {
            description: criterion.description,
            points: criterion.points,
            required: criterion.required,
            met: result?.met ?? false,
            rationale: result?.rationale ?? "",
          };
        }),
      };
    }),
  });
}
