import type { DecodedIdToken } from "firebase-admin/auth";
import { describe, expect, it, vi } from "vitest";

import { extractBearerToken, verifyRequestAuth } from "@/server/auth/verify-request";
import { ApiError } from "@/server/http/api-error";

function request(authorization?: string) {
  return new Request("http://localhost/api/me", {
    headers: authorization ? { authorization } : {},
  });
}

const decoded = (overrides: Partial<DecodedIdToken> = {}) =>
  ({ uid: "user-1", firebase: { sign_in_provider: "anonymous" }, ...overrides }) as DecodedIdToken;

describe("extractBearerToken", () => {
  it.each([
    [null, null],
    ["", null],
    ["Bearer", null],
    ["Bearer ", null],
    ["Basic abc", null],
    ["Bearer a b", null],
    ["bearer abc", null],
    ["Bearer abc.def.ghi", "abc.def.ghi"],
  ])("%s → %s", (header, expected) => {
    expect(extractBearerToken(header)).toBe(expected);
  });
});

describe("verifyRequestAuth", () => {
  it("returns uid and anonymous flag for a valid token", async () => {
    const verify = vi.fn().mockResolvedValue(decoded());
    await expect(verifyRequestAuth(request("Bearer good.token.x"), verify)).resolves.toEqual({
      uid: "user-1",
      isAnonymous: true,
    });
    expect(verify).toHaveBeenCalledWith("good.token.x");
  });

  it("does not call the verifier when the header is missing or malformed", async () => {
    const verify = vi.fn();
    await expect(verifyRequestAuth(request(), verify)).rejects.toMatchObject({
      code: "UNAUTHENTICATED",
    });
    await expect(verifyRequestAuth(request("Token abc"), verify)).rejects.toMatchObject({
      code: "UNAUTHENTICATED",
    });
    expect(verify).not.toHaveBeenCalled();
  });

  it.each(["auth/id-token-expired", "auth/argument-error", "auth/id-token-revoked", undefined])(
    "maps verifier failure %s to the same UNAUTHENTICATED response",
    async (code) => {
      const verify = vi.fn().mockRejectedValue(Object.assign(new Error("boom"), { code }));
      const error = await verifyRequestAuth(request("Bearer bad.token.x"), verify).catch((e) => e);
      expect(error).toBeInstanceOf(ApiError);
      expect(error).toMatchObject({
        code: "UNAUTHENTICATED",
        status: 401,
        message: "로그인이 필요합니다.",
      });
      expect(error.reason).toContain(code ?? "unknown");
    },
  );

  it("reports non-anonymous providers", async () => {
    const verify = vi
      .fn()
      .mockResolvedValue(decoded({ firebase: { sign_in_provider: "password" } as never }));
    await expect(verifyRequestAuth(request("Bearer t"), verify)).resolves.toMatchObject({
      isAnonymous: false,
    });
  });
});
