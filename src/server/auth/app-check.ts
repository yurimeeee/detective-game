import "server-only";

import { getAppCheck } from "firebase-admin/app-check";

import { getAdminApp } from "@/server/firebase-admin";
import { ApiError } from "@/server/http/api-error";

const APP_CHECK_MESSAGE = "보안 확인에 실패했습니다. 새로고침한 뒤 다시 시도해 주세요.";

type VerifyAppCheck = (token: string) => Promise<unknown>;

/**
 * APP_CHECK_ENFORCE=true일 때만 App Check 토큰을 요구한다(ADR-024). 익명 계정을 대량으로 만들어
 * 사용자별 한도를 우회하는 자동화를 줄이기 위한 것으로, 실제 Firebase 프로젝트와 reCAPTCHA 키가 있어야 켤 수 있다.
 */
export async function enforceAppCheck(
  request: Request,
  enforced: boolean = process.env.APP_CHECK_ENFORCE === "true",
  verify: VerifyAppCheck = (token) => getAppCheck(getAdminApp()).verifyToken(token),
): Promise<void> {
  if (!enforced) return;
  const token = request.headers.get("x-firebase-appcheck");
  if (!token) throw new ApiError("FORBIDDEN", APP_CHECK_MESSAGE, "missing app check token");
  try {
    await verify(token);
  } catch (error) {
    const code = (error as { code?: string } | null)?.code ?? "unknown";
    throw new ApiError("FORBIDDEN", APP_CHECK_MESSAGE, `app check rejected (${code})`);
  }
}
