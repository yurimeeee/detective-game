import "server-only";

import type { Firestore } from "firebase-admin/firestore";

import { isPublishable } from "@/domain/content-status";
import { getAdminDb } from "@/server/firebase-admin";
import { ApiError } from "@/server/http/api-error";
import {
  CaseDocSchema,
  CaseSecretSchema,
  type CaseDoc,
  type CaseSecret,
} from "@/server/schemas/case-docs";
import { COLLECTIONS, parseSnapshot } from "@/server/repos/firestore-utils";
import {
  type CaseListFilter,
  type PublicCaseSummary,
  PublicCaseSummarySchema,
  sortCases,
} from "@/shared/case";
import { CaseIdSchema } from "@/shared/ids";

const LIST_LIMIT = 100;

/** 저장 문서 → 공개 응답. 공개 스키마를 통과시켜 화이트리스트 외 필드를 제거한다. */
export function toPublicCase(id: string, doc: CaseDoc): PublicCaseSummary {
  return PublicCaseSummarySchema.parse({ ...doc, id });
}

export async function listPublishedCases(
  filter: CaseListFilter = {},
  db: Firestore = getAdminDb(),
): Promise<PublicCaseSummary[]> {
  let query = db.collection(COLLECTIONS.cases).where("published", "==", true);
  if (filter.genre) query = query.where("genre", "==", filter.genre);
  if (filter.difficulty) query = query.where("difficulty", "==", filter.difficulty);
  const snap = await query.orderBy("sortOrder").limit(LIST_LIMIT).get();

  const cases: PublicCaseSummary[] = [];
  for (const doc of snap.docs) {
    try {
      cases.push(toPublicCase(doc.id, parseSnapshot(CaseDocSchema, doc)));
    } catch (error) {
      // 손상된 사건 하나가 목록 전체를 막지 않도록 건너뛰고 기록한다.
      console.error(`[cases] skipped invalid case ${doc.id}`, (error as Error).message);
    }
  }
  return sortCases(cases, filter.sort);
}

/** 공개된 사건만 반환. 잘못된 ID·미공개·없음은 모두 null(존재 여부를 구분하지 않는다). */
export async function getPublishedCase(
  caseId: string,
  db: Firestore = getAdminDb(),
): Promise<{ summary: PublicCaseSummary; contentVersion: number } | null> {
  if (!CaseIdSchema.safeParse(caseId).success) return null;
  const snap = await db.collection(COLLECTIONS.cases).doc(caseId).get();
  if (!snap.exists) return null;
  const doc = parseSnapshot(CaseDocSchema, snap);
  if (!doc.published) return null;
  return { summary: toPublicCase(caseId, doc), contentVersion: doc.contentVersion };
}

/**
 * 세션 화면용 공개 정보. 진행 중에 사건이 비공개로 바뀌어도 이미 시작한 세션은 이어서 볼 수 있도록
 * 공개 여부를 확인하지 않는다. 호출자는 세션 소유권을 먼저 확인해야 한다.
 */
export async function getCaseSummaryForSession(
  caseId: string,
  db: Firestore = getAdminDb(),
): Promise<PublicCaseSummary> {
  const snap = await db.collection(COLLECTIONS.cases).doc(caseId).get();
  if (!snap.exists) throw new ApiError("INTERNAL", undefined, `session case ${caseId} missing`);
  return toPublicCase(caseId, parseSnapshot(CaseDocSchema, snap));
}

export function caseSecretRef(
  caseId: string,
  contentVersion: number,
  db: Firestore = getAdminDb(),
) {
  return db
    .collection(COLLECTIONS.caseSecrets)
    .doc(caseId)
    .collection(COLLECTIONS.caseSecretVersions)
    .doc(String(contentVersion));
}

/** 서버 전용: 세션에 고정된 버전의 비공개 진상. 클라이언트 응답에 직접 넣지 말 것. */
export async function getCaseSecret(
  caseId: string,
  contentVersion: number,
  db: Firestore = getAdminDb(),
): Promise<CaseSecret | null> {
  const snap = await caseSecretRef(caseId, contentVersion, db).get();
  return snap.exists ? parseSnapshot(CaseSecretSchema, snap) : null;
}

export class PublishGateError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PublishGateError";
  }
}

/**
 * 공개 상태 변경. 공개하려면 현재 contentVersion의 진상이 APPROVED여야 한다(사람 승인 게이트).
 * 시드 스크립트(STEP 05)만 호출한다.
 */
export async function setCasePublished(
  caseId: string,
  published: boolean,
  db: Firestore = getAdminDb(),
): Promise<void> {
  const caseRef = db.collection(COLLECTIONS.cases).doc(caseId);
  await db.runTransaction(async (tx) => {
    const caseSnap = await tx.get(caseRef);
    if (!caseSnap.exists) throw new PublishGateError(`case ${caseId} not found`);
    const doc = parseSnapshot(CaseDocSchema, caseSnap);

    if (published) {
      const secretRef = db
        .collection(COLLECTIONS.caseSecrets)
        .doc(caseId)
        .collection(COLLECTIONS.caseSecretVersions)
        .doc(String(doc.contentVersion));
      const secretSnap = await tx.get(secretRef);
      if (!secretSnap.exists)
        throw new PublishGateError(`case ${caseId} v${doc.contentVersion} has no secret`);
      const secret = parseSnapshot(CaseSecretSchema, secretSnap);
      if (!isPublishable(secret.validation.status)) {
        throw new PublishGateError(`case ${caseId} is ${secret.validation.status}, not APPROVED`);
      }
    }
    tx.update(caseRef, { published });
  });
}
