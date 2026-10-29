import { z } from "zod";

/**
 * 브라우저에 번들되는 공개 Firebase 설정. 비밀이 아니다.
 * NEXT_PUBLIC_* 는 빌드 시 인라인되므로 반드시 `process.env.NAME` 형태로 직접 참조한다.
 */
const clientEnvSchema = z
  .object({
    apiKey: z.string().min(1),
    authDomain: z.string().min(1),
    projectId: z.string().min(1),
    appId: z.string().min(1),
    useEmulator: z.boolean(),
    authEmulatorHost: z.string().min(1),
    deployEnv: z.string().optional(),
  })
  .refine((env) => !(env.useEmulator && env.deployEnv === "production"), {
    message: "Firebase emulator must not be enabled in a production deployment",
  });

export type ClientEnv = z.infer<typeof clientEnvSchema>;

export function readClientEnv(): ClientEnv {
  const result = clientEnvSchema.safeParse({
    apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
    authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
    projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
    appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
    useEmulator: process.env.NEXT_PUBLIC_USE_FIREBASE_EMULATOR === "true",
    authEmulatorHost: process.env.NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_HOST ?? "127.0.0.1:9099",
    deployEnv: process.env.NEXT_PUBLIC_VERCEL_ENV,
  });
  if (!result.success) {
    const fields = result.error.issues.map((i) => i.path.join(".") || i.message).join(", ");
    throw new Error(`Invalid Firebase client configuration: ${fields}`);
  }
  return result.data;
}
