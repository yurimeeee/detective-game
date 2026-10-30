import "server-only";

import { validateCaseBundle } from "@/server/content/validate-case";
import { parseAiEnv, parseServerEnv } from "@/server/env";

/** 공개 시 필요한 승인 사건 수(docs/ACCEPTANCE.md). */
export const MIN_APPROVED_CASES = 6;

export type ReleaseReport = { errors: string[]; warnings: string[] };

const CLIENT_VARS = [
  "NEXT_PUBLIC_FIREBASE_API_KEY",
  "NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN",
  "NEXT_PUBLIC_FIREBASE_PROJECT_ID",
  "NEXT_PUBLIC_FIREBASE_APP_ID",
];

/**
 * 운영 환경 변수 점검. 운영 배포인 것처럼 검사하므로 에뮬레이터 설정과 mock은 오류가 된다.
 * 결과에는 변수 이름만 넣고 값은 넣지 않는다.
 */
export function checkReleaseEnv(source: Record<string, string | undefined>): ReleaseReport {
  const errors: string[] = [];
  const warnings: string[] = [];
  const production = { ...source, APP_ENV: "production" };
  const attempt = (check: () => void) => {
    try {
      check();
    } catch (error) {
      errors.push((error as Error).message);
    }
  };

  attempt(() => parseServerEnv(production));
  attempt(() => parseAiEnv(production));

  for (const name of CLIENT_VARS) {
    if (!source[name]) errors.push(`${name} is missing`);
  }
  if (source.NEXT_PUBLIC_USE_FIREBASE_EMULATOR === "true") {
    errors.push("NEXT_PUBLIC_USE_FIREBASE_EMULATOR must not be true");
  }

  const serverProject = source.FIREBASE_PROJECT_ID;
  if (!serverProject) errors.push("FIREBASE_PROJECT_ID is missing");
  if (serverProject?.startsWith("demo-")) {
    errors.push("FIREBASE_PROJECT_ID is a demo project");
  }
  if (serverProject && serverProject !== source.NEXT_PUBLIC_FIREBASE_PROJECT_ID) {
    errors.push("FIREBASE_PROJECT_ID and NEXT_PUBLIC_FIREBASE_PROJECT_ID differ");
  }
  if (serverProject && /(^|-)(dev|test|staging)(-|$)/.test(serverProject)) {
    warnings.push("FIREBASE_PROJECT_ID looks like a non-production project");
  }

  const enforced = source.APP_CHECK_ENFORCE === "true";
  if (enforced && !source.NEXT_PUBLIC_RECAPTCHA_SITE_KEY) {
    errors.push("APP_CHECK_ENFORCE needs NEXT_PUBLIC_RECAPTCHA_SITE_KEY");
  }
  if (!enforced) {
    warnings.push("APP_CHECK_ENFORCE is off: mass anonymous accounts can bypass per-user limits");
  }
  for (const name of ["AI_DAILY_JUDGE_LIMIT", "AI_DAILY_GRADE_LIMIT"]) {
    if (!source[name]?.trim()) warnings.push(`${name} is unset: using the default cap`);
  }
  return { errors, warnings };
}

/** 사건 파일 점검. 시드 게이트와 같은 검증을 쓰므로 여기서 통과한 사건만 공개된다. */
export function checkReleaseContent(
  bundles: { file: unknown; regression?: unknown; expectedId?: string }[],
): ReleaseReport & { approved: string[] } {
  const reports = bundles.map((bundle) =>
    validateCaseBundle(bundle.file, bundle.regression, { expectedId: bundle.expectedId }),
  );
  const approved = reports.filter((r) => r.seedable).map((r) => r.caseId);
  const errors =
    approved.length < MIN_APPROVED_CASES
      ? [`APPROVED cases: ${approved.length} < ${MIN_APPROVED_CASES}`]
      : [];
  const warnings = reports
    .filter((r) => !r.seedable)
    .map((r) => `${r.caseId} is not published (${r.status})`);
  return { errors, warnings, approved };
}
