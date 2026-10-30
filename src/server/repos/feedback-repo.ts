import "server-only";

import type { Firestore } from "firebase-admin/firestore";

import { getAdminDb } from "@/server/firebase-admin";
import { COLLECTIONS } from "@/server/repos/firestore-utils";
import type { OwnedSession } from "@/server/repos/sessions-repo";
import { FeedbackDocSchema } from "@/server/schemas/session-docs";
import type { SubmitFeedbackBody } from "@/shared/game";

const ALREADY_EXISTS = 6;

/**
 * 베타 피드백 저장. 호출자는 세션 소유권을 먼저 확인해야 한다. 문서 ID가 세션+requestId라 재전송해도 하나만 남는다.
 * 본문은 플레이어가 쓴 글이므로 로그에 남기지 않는다.
 */
export async function saveFeedback(
  session: OwnedSession,
  uid: string,
  { requestId, category, message }: SubmitFeedbackBody,
  now: Date = new Date(),
  db: Firestore = getAdminDb(),
): Promise<void> {
  const doc = FeedbackDocSchema.parse({
    userId: uid,
    sessionId: session.id,
    caseId: session.caseId,
    caseVersion: session.caseVersion,
    category,
    message,
    createdAt: now,
  });
  await db
    .collection(COLLECTIONS.feedback)
    .doc(`${session.id}_${requestId}`)
    .create(doc)
    .catch((error: { code?: unknown }) => {
      if (error.code !== ALREADY_EXISTS) throw error;
    });
}
