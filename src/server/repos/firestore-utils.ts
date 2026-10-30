import "server-only";

import { Timestamp, type DocumentSnapshot } from "firebase-admin/firestore";
import type { z } from "zod";

import { ApiError } from "@/server/http/api-error";

export const COLLECTIONS = {
  cases: "cases",
  caseSecrets: "caseSecrets",
  caseSecretVersions: "versions",
  users: "users",
  activeSessions: "activeSessions",
  sessions: "gameSessions",
  questions: "questions",
  attempts: "attempts",
  notes: "notes",
  requests: "requests",
  rateLimits: "rateLimits",
  feedback: "feedback",
} as const;

/** Firestore Timestamp를 Date로 재귀 변환한다(스키마는 Date 기준). */
export function fromFirestore(value: unknown): unknown {
  if (value instanceof Timestamp) return value.toDate();
  if (Array.isArray(value)) return value.map(fromFirestore);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, fromFirestore(v)]));
  }
  return value;
}

/**
 * 문서를 스키마로 검증한다. 손상된 문서는 INTERNAL로 처리하고, 문서 내용은 오류에 포함하지 않는다
 * (비밀 문서일 수 있으므로 필드 경로만 기록).
 */
export function parseSnapshot<T extends z.ZodType>(schema: T, snap: DocumentSnapshot): z.infer<T> {
  const result = schema.safeParse(fromFirestore(snap.data()));
  if (!result.success) {
    const paths = result.error.issues.map((i) => i.path.join(".") || "(root)").join(", ");
    throw new ApiError("INTERNAL", undefined, `invalid document ${snap.ref.path}: ${paths}`);
  }
  return result.data;
}
