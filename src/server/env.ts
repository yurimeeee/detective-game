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
