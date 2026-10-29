import "server-only";

import type { Firestore } from "firebase-admin/firestore";

import { toStoredDocuments, type CaseFile } from "@/server/content/case-file";
import { validateCaseBundle, type ValidationReport } from "@/server/content/validate-case";
import { setCasePublished } from "@/server/repos/cases-repo";
import { COLLECTIONS, fromFirestore } from "@/server/repos/firestore-utils";

export type SeedBundle = { file: unknown; regression?: unknown; expectedId?: string };

export type SeedOutcome =
  | { caseId: string; action: "published" | "unchanged" | "unpublished" | "skipped"; detail?: string }
  | { caseId: string; action: "blocked"; detail: string };

/** Date를 ISO로 바꾸고 키를 정렬해 비교 가능한 문자열을 만든다. */
function stable(value: unknown): string {
  const normalize = (v: unknown): unknown => {
    if (v instanceof Date) return v.toISOString();
    if (Array.isArray(v)) return v.map(normalize);
    if (v && typeof v === "object") {
      return Object.fromEntries(
        Object.keys(v)
          .sort()
          .map((k) => [k, normalize((v as Record<string, unknown>)[k])]),
      );
    }
    return v;
  };
  return JSON.stringify(normalize(value));
}

/**
 * 사건 파일을 Firestore에 반영한다(멱등).
 * - 검증 오류가 있거나 APPROVED가 아니면 공개하지 않는다. 이미 공개된 사건이 APPROVED가 아니게 되면 비공개로 돌린다.
 * - 같은 contentVersion의 비밀이 이미 있고 내용이 다르면 차단한다(진행 중 세션이 고정한 정답 보호 → 버전 올릴 것).
 * - 비밀 버전은 덮어쓰지 않고 새 버전만 추가한다.
 */
export async function seedCases(db: Firestore, bundles: SeedBundle[]): Promise<SeedOutcome[]> {
  const outcomes: SeedOutcome[] = [];
  for (const bundle of bundles) {
    const report = validateCaseBundle(bundle.file, bundle.regression, { expectedId: bundle.expectedId });
    outcomes.push(await seedOne(db, bundle.file as CaseFile, report));
  }
  return outcomes;
}

async function seedOne(db: Firestore, file: CaseFile, report: ValidationReport): Promise<SeedOutcome> {
  const caseId = report.caseId;
  const caseRef = db.collection(COLLECTIONS.cases).doc(caseId);

  if (!report.seedable) {
    const existing = report.status === "INVALID" ? undefined : await caseRef.get();
    if (existing?.exists && existing.get("published") === true) {
      await setCasePublished(caseId, false, db);
      return { caseId, action: "unpublished", detail: `status ${report.status}` };
    }
    if (report.errors.length > 0) {
      return { caseId, action: "blocked", detail: report.errors.join("; ") };
    }
    return { caseId, action: "skipped", detail: `status ${report.status} (not APPROVED)` };
  }

  const { caseDoc, secret } = toStoredDocuments(file);
  const secretRef = db
    .collection(COLLECTIONS.caseSecrets)
    .doc(caseId)
    .collection(COLLECTIONS.caseSecretVersions)
    .doc(String(file.contentVersion));

  const result = await db.runTransaction(async (tx) => {
    const [caseSnap, secretSnap] = await Promise.all([tx.get(caseRef), tx.get(secretRef)]);
    const currentVersion = caseSnap.exists ? Number(caseSnap.get("contentVersion")) : 0;
    if (currentVersion > file.contentVersion) {
      return { blocked: `stored contentVersion ${currentVersion} is newer than file ${file.contentVersion}` };
    }
    if (secretSnap.exists) {
      if (stable(fromFirestore(secretSnap.data())) !== stable(secret)) {
        return { blocked: `v${file.contentVersion} already stored with different content — bump contentVersion` };
      }
    } else {
      tx.create(secretRef, secret);
    }
    const unchangedCase =
      caseSnap.exists &&
      caseSnap.get("published") === true &&
      stable({ ...fromFirestore(caseSnap.data()) as object, published: false }) === stable(caseDoc);
    if (!unchangedCase) {
      // 공개 플래그는 아래 setCasePublished의 승인 게이트를 통해서만 켠다.
      tx.set(caseRef, caseDoc);
    }
    return { unchanged: unchangedCase && secretSnap.exists };
  });

  if ("blocked" in result) return { caseId, action: "blocked", detail: result.blocked as string };
  if (result.unchanged) return { caseId, action: "unchanged" };
  await setCasePublished(caseId, true, db);
  return { caseId, action: "published", detail: `v${file.contentVersion}` };
}
