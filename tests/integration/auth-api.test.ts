import { describe, expect, it, vi } from "vitest";

import { GET } from "@/app/api/me/route";

import { PROJECT_ID, decodePayload, signUpAnonymous, withPayload } from "./helpers";

function call(authorization?: string) {
  return GET(
    new Request("http://localhost/api/me", { headers: authorization ? { authorization } : {} }),
    {},
  );
}

async function expectUnauthenticated(res: Response) {
  expect(res.status).toBe(401);
  const body = await res.json();
  expect(body).toMatchObject({ code: "UNAUTHENTICATED", message: "로그인이 필요합니다." });
  expect(typeof body.requestId).toBe("string");
}

describe("GET /api/me (Auth emulator)", () => {
  vi.spyOn(console, "warn").mockImplementation(() => {});

  it("accepts a valid anonymous ID token", async () => {
    const { uid, idToken } = await signUpAnonymous();
    const res = await call(`Bearer ${idToken}`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ uid, isAnonymous: true });
  });

  it("rejects a missing token", async () => {
    await expectUnauthenticated(await call());
  });

  it("rejects a malformed header", async () => {
    const { idToken } = await signUpAnonymous();
    await expectUnauthenticated(await call(`Basic ${idToken}`));
    await expectUnauthenticated(await call("Bearer not-a-jwt"));
  });

  it("rejects a token tampered to target another project (aud/iss)", async () => {
    const { idToken } = await signUpAnonymous();
    const forged = withPayload(idToken, {
      aud: "other-project",
      iss: "https://securetoken.google.com/other-project",
    });
    await expectUnauthenticated(await call(`Bearer ${forged}`));
  });

  it("rejects an expired token", async () => {
    const { idToken } = await signUpAnonymous();
    const now = Math.floor(Date.now() / 1000);
    const expired = withPayload(idToken, {
      iat: now - 7200,
      exp: now - 3600,
      auth_time: now - 7200,
    });
    await expectUnauthenticated(await call(`Bearer ${expired}`));
  });

  it("rejects a token with an empty subject", async () => {
    const { idToken } = await signUpAnonymous();
    await expectUnauthenticated(await call(`Bearer ${withPayload(idToken, { sub: "" })}`));
  });

  it("control: the emulator does not verify signatures — a re-signed-looking token with valid claims passes", async () => {
    // 위 변조/만료 거부가 서명 때문이 아니라 aud·iss·exp·sub 검사 때문임을 보여 주는 대조군.
    // 운영에서는 서명 검증이 필수이므로 서버는 운영 배포에서 에뮬레이터 모드를 거부한다(ADR-015, server-env 단위 테스트).
    const { uid, idToken } = await signUpAnonymous();
    const res = await call(`Bearer ${withPayload(idToken, { extra_claim: "x" })}`);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ uid });
  });

  it("issues tokens for the demo project", async () => {
    const { idToken } = await signUpAnonymous();
    expect(decodePayload(idToken).aud).toBe(PROJECT_ID);
  });
});
