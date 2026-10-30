import "server-only";

import type { DecodedIdToken } from "firebase-admin/auth";

import { enforceAppCheck } from "@/server/auth/app-check";
import { getAdminAuth } from "@/server/firebase-admin";
import { ApiError } from "@/server/http/api-error";

export type AuthContext = {
  uid: string;
  isAnonymous: boolean;
};

/** Authorization 헤더에서 Bearer 토큰만 추출한다. 형식이 틀리면 null. */
export function extractBearerToken(header: string | null): string | null {
  if (!header) return null;
  const match = /^Bearer ([A-Za-z0-9._-]+)$/.exec(header.trim());
  return match ? match[1] : null;
}

type VerifyFn = (token: string) => Promise<DecodedIdToken>;

/**
 * Firebase ID 토큰을 검증해 uid를 반환한다. 실패 사유는 로그용 reason에만 남기고
 * 클라이언트에는 항상 동일한 UNAUTHENTICATED 응답을 준다(토큰 상태 추측 방지).
 */
export async function verifyRequestAuth(
  request: Request,
  verify: VerifyFn = (token) => getAdminAuth().verifyIdToken(token),
): Promise<AuthContext> {
  const header = request.headers.get("authorization");
  if (!header) throw new ApiError("UNAUTHENTICATED", undefined, "missing authorization header");

  const token = extractBearerToken(header);
  if (!token) throw new ApiError("UNAUTHENTICATED", undefined, "malformed authorization header");

  let decoded: DecodedIdToken;
  try {
    decoded = await verify(token);
  } catch (error) {
    const code = (error as { code?: string } | null)?.code ?? "unknown";
    throw new ApiError("UNAUTHENTICATED", undefined, `token rejected (${code})`);
  }

  await enforceAppCheck(request);

  return { uid: decoded.uid, isAnonymous: decoded.firebase?.sign_in_provider === "anonymous" };
}
