import "server-only";

import { z } from "zod";

/**
 * 서버 전용 환경. Firebase Admin 자격 증명은 여기서만 읽는다.
 * 에뮬레이터 모드(FIREBASE_AUTH_EMULATOR_HOST/FIRESTORE_EMULATOR_HOST)에서는 자격 증명이 필요 없지만,
 * 에뮬레이터 모드의 Admin SDK는 ID 토큰 서명을 검증하지 않으므로 운영 배포에서는 절대 허용하지 않는다.
 */
const serverEnvSchema = z
  .object({
    projectId: z.string().min(1),
    clientEmail: z.string().email().optional(),
    privateKey: z.string().min(1).optional(),
    authEmulatorHost: z.string().min(1).optional(),
    firestoreEmulatorHost: z.string().min(1).optional(),
    isProductionDeploy: z.boolean(),
  })
  .superRefine((env, ctx) => {
    const emulator = Boolean(env.authEmulatorHost || env.firestoreEmulatorHost);
    if (emulator && env.isProductionDeploy) {
      ctx.addIssue({
        code: "custom",
        message: "Firebase emulator hosts are set in a production deployment",
      });
    }
    if (!emulator && (!env.clientEmail || !env.privateKey)) {
      ctx.addIssue({
        code: "custom",
        message: "FIREBASE_CLIENT_EMAIL and FIREBASE_PRIVATE_KEY are required outside the emulator",
      });
    }
  });

export type ServerEnv = z.infer<typeof serverEnvSchema> & { useEmulator: boolean };

export function parseServerEnv(source: Record<string, string | undefined>): ServerEnv {
  const result = serverEnvSchema.safeParse({
    projectId: source.FIREBASE_PROJECT_ID || source.GCLOUD_PROJECT,
    clientEmail: source.FIREBASE_CLIENT_EMAIL || undefined,
    // Vercel 등에서 줄바꿈이 \n 문자열로 저장되는 경우를 복원한다.
    privateKey: source.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, "\n") || undefined,
    authEmulatorHost: source.FIREBASE_AUTH_EMULATOR_HOST || undefined,
    firestoreEmulatorHost: source.FIRESTORE_EMULATOR_HOST || undefined,
    isProductionDeploy: source.VERCEL_ENV === "production" || source.APP_ENV === "production",
  });
  if (!result.success) {
    // 값 자체는 절대 메시지에 포함하지 않는다.
    throw new Error(
      `Invalid server environment: ${result.error.issues.map((i) => i.message).join("; ")}`,
    );
  }
  const env = result.data;
  return { ...env, useEmulator: Boolean(env.authEmulatorHost || env.firestoreEmulatorHost) };
}

let cached: ServerEnv | undefined;

export function getServerEnv(): ServerEnv {
  cached ??= parseServerEnv(process.env);
  return cached;
}

export const DEFAULT_JUDGE_MODEL = "claude-haiku-5-5";
export const DEFAULT_GRADER_MODEL = "claude-sonnet-5-5";
/** 하루 전역 AI 호출 상한 기본값(ADR-023). 0이면 해당 호출을 모두 막는다. */
export const DEFAULT_DAILY_JUDGE_LIMIT = 2000;
export const DEFAULT_DAILY_GRADE_LIMIT = 200;

const aiEnvSchema = z
  .object({
    provider: z.enum(["mock", "anthropic"]),
    apiKey: z.string().min(1).optional(),
    judgeModel: z.string().min(1),
    graderModel: z.string().min(1),
    dailyJudgeLimit: z.coerce.number().int().min(0),
    dailyGradeLimit: z.coerce.number().int().min(0),
    isProductionDeploy: z.boolean(),
  })
  .superRefine((env, ctx) => {
    if (env.provider === "anthropic" && !env.apiKey) {
      ctx.addIssue({
        code: "custom",
        message: "ANTHROPIC_API_KEY is required for AI_PROVIDER=anthropic",
      });
    }
    if (env.provider === "mock" && env.isProductionDeploy) {
      ctx.addIssue({ code: "custom", message: "AI_PROVIDER=mock is not allowed in production" });
    }
  });

export type AiEnv = z.infer<typeof aiEnvSchema>;

/** AI 설정. 기본값은 비용이 들지 않는 mock이고, 실제 호출은 AI_PROVIDER=anthropic을 명시해야 한다. */
export function parseAiEnv(source: Record<string, string | undefined>): AiEnv {
  const result = aiEnvSchema.safeParse({
    provider: source.AI_PROVIDER || "mock",
    apiKey: source.ANTHROPIC_API_KEY || undefined,
    judgeModel: source.AI_JUDGE_MODEL || DEFAULT_JUDGE_MODEL,
    graderModel: source.AI_GRADER_MODEL || DEFAULT_GRADER_MODEL,
    dailyJudgeLimit: source.AI_DAILY_JUDGE_LIMIT?.trim() || DEFAULT_DAILY_JUDGE_LIMIT,
    dailyGradeLimit: source.AI_DAILY_GRADE_LIMIT?.trim() || DEFAULT_DAILY_GRADE_LIMIT,
    isProductionDeploy: source.VERCEL_ENV === "production" || source.APP_ENV === "production",
  });
  if (!result.success) {
    throw new Error(
      `Invalid AI environment: ${result.error.issues.map((i) => i.message).join("; ")}`,
    );
  }
  return result.data;
}
