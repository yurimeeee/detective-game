export const PROJECT_ID = "demo-migung";

export function authEmulatorHost(): string {
  const host = process.env.FIREBASE_AUTH_EMULATOR_HOST;
  if (!host)
    throw new Error("FIREBASE_AUTH_EMULATOR_HOST is not set — run via `pnpm test:integration`");
  return host;
}

/** Auth 에뮬레이터 REST로 익명 사용자를 만들고 ID 토큰을 받는다. */
export async function signUpAnonymous(): Promise<{ uid: string; idToken: string }> {
  const res = await fetch(
    `http://${authEmulatorHost()}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-api-key`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ returnSecureToken: true }),
    },
  );
  if (!res.ok) throw new Error(`signUp failed: ${res.status}`);
  const body = (await res.json()) as { localId: string; idToken: string };
  return { uid: body.localId, idToken: body.idToken };
}

const b64url = (value: object | string) =>
  Buffer.from(typeof value === "string" ? value : JSON.stringify(value)).toString("base64url");

export function decodePayload(token: string): Record<string, unknown> {
  return JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString("utf8"));
}

/** 기존 토큰의 헤더·서명은 유지하고 payload만 바꾼다(변조 토큰). */
export function withPayload(token: string, patch: Record<string, unknown>): string {
  const [header, , signature] = token.split(".");
  return [header, b64url({ ...decodePayload(token), ...patch }), signature].join(".");
}

/** Firestore 에뮬레이터의 모든 문서를 삭제한다(에뮬레이터 전용 REST). */
export async function clearFirestore(): Promise<void> {
  const host = process.env.FIRESTORE_EMULATOR_HOST;
  if (!host)
    throw new Error("FIRESTORE_EMULATOR_HOST is not set — run via `pnpm test:integration`");
  const res = await fetch(
    `http://${host}/emulator/v1/projects/${PROJECT_ID}/databases/(default)/documents`,
    { method: "DELETE" },
  );
  if (!res.ok) throw new Error(`clearFirestore failed: ${res.status}`);
}
