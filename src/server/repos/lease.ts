import "server-only";

import type { Firestore, Transaction } from "firebase-admin/firestore";

import { getAdminDb } from "@/server/firebase-admin";
import { ApiError } from "@/server/http/api-error";
import { parseSnapshot } from "@/server/repos/firestore-utils";
import { requestRef, sessionRef } from "@/server/repos/sessions-repo";
import {
  GameSessionDocSchema,
  RequestDocSchema,
  type GameSessionDoc,
  type InFlight,
  type RequestDoc,
} from "@/server/schemas/session-docs";

/**
 * 세션의 AI 호출 자리를 예약한다(불변조건 4·5). 호출자의 트랜잭션 안에서, 다른 쓰기보다 먼저 부른다.
 * 진행 중인 예약이 있으면 CONFLICT, 만료된 예약은 회수한다. 횟수는 확정 때만 늘어나므로 되돌릴 것이 없다.
 */
export async function acquireLeaseInTx(
  tx: Transaction,
  params: {
    sessionId: string;
    session: GameSessionDoc;
    requestId: string;
    kind: InFlight["kind"];
    fingerprint: string;
    existing?: RequestDoc;
    leaseMs: number;
    now: Date;
    db: Firestore;
  },
): Promise<GameSessionDoc> {
  const { sessionId, session, requestId, kind, fingerprint, existing, leaseMs, now, db } = params;
  const lease = session.inFlight;
  if (lease && lease.expiresAt > now) {
    throw new ApiError("CONFLICT", undefined, "another request is in flight");
  }
  if (lease && lease.requestId !== requestId) {
    const staleRef = requestRef(sessionId, lease.requestId, db);
    const staleSnap = await tx.get(staleRef);
    if (staleSnap.exists) tx.update(staleRef, { status: "FAILED", updatedAt: now });
  }

  const next = GameSessionDocSchema.parse({
    ...session,
    inFlight: { requestId, kind, expiresAt: new Date(now.getTime() + leaseMs) },
    version: session.version + 1,
  });
  tx.set(sessionRef(sessionId, db), next);
  tx.set(
    requestRef(sessionId, requestId, db),
    RequestDocSchema.parse({
      kind,
      status: "PENDING",
      fingerprint,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    } satisfies RequestDoc),
  );
  return next;
}

/** AI 호출 실패 시 예약을 푼다. 횟수는 그대로이고, 이 요청의 예약이 아니면 아무것도 하지 않는다. */
export async function releaseLease(
  sessionId: string,
  requestId: string,
  now: Date = new Date(),
  db: Firestore = getAdminDb(),
): Promise<void> {
  const ref = sessionRef(sessionId, db);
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
    tx.update(requestRef(sessionId, requestId, db), { status: "FAILED", updatedAt: now });
  });
}
