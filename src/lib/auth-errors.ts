/** Firebase Auth 오류 코드를 사용자 문구와 재시도 가능 여부로 변환한다. */
const RETRYABLE = new Set(["auth/network-request-failed", "auth/internal-error", "auth/timeout"]);

export function isRetryableAuthError(error: unknown): boolean {
  const code = (error as { code?: string } | null)?.code;
  return code !== undefined && RETRYABLE.has(code);
}

export function authErrorMessage(error: unknown): string {
  const code = (error as { code?: string } | null)?.code;
  switch (code) {
    case "auth/network-request-failed":
    case "auth/timeout":
      return "네트워크 연결을 확인한 뒤 다시 시도해 주세요.";
    case "auth/too-many-requests":
      return "요청이 많아 잠시 제한되었습니다. 잠시 후 다시 시도해 주세요.";
    case "auth/operation-not-allowed":
    case "auth/admin-restricted-operation":
      return "현재 익명 로그인을 사용할 수 없습니다.";
    default:
      return "로그인 중 문제가 발생했습니다. 다시 시도해 주세요.";
  }
}
