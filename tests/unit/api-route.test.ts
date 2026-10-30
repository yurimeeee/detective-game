import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

import { ApiError } from "@/server/http/api-error";
import { errorResponse, getTraceId, withApi } from "@/server/http/route";

describe("withApi", () => {
  afterEach(() => vi.restoreAllMocks());

  it("returns the consistent error shape for ApiError", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const handler = withApi(async () => {
      throw new ApiError("UNAUTHENTICATED", undefined, "missing header");
    });
    const res = await handler(
      new Request("http://x", { headers: { "x-request-id": "trace-12345" } }),
      {},
    );
    expect(res.status).toBe(401);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({
      code: "UNAUTHENTICATED",
      message: "로그인이 필요합니다.",
      requestId: "trace-12345",
    });
  });

  it("hides unexpected error details from the response", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const handler = withApi(async () => {
      throw new Error("db password=hunter2");
    });
    const res = await handler(new Request("http://x"), {});
    const body = await res.json();
    expect(res.status).toBe(500);
    expect(body.code).toBe("INTERNAL");
    expect(JSON.stringify(body)).not.toContain("hunter2");
    expect(log).toHaveBeenCalled();
  });

  it("adds no-store and trace id to successful responses", async () => {
    const handler = withApi(async () => Response.json({ ok: true }));
    const res = await handler(new Request("http://x"), {});
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.get("x-request-id")).toMatch(/^[0-9a-f-]{36}$/);
  });
});

describe("getTraceId", () => {
  it("rejects unsafe client-supplied ids", () => {
    const id = getTraceId(new Request("http://x", { headers: { "x-request-id": "<script>" } }));
    expect(id).not.toBe("<script>");
  });

  it("does not report a client-aborted request as a server error", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const controller = new AbortController();
    const handler = withApi(async () => {
      controller.abort();
      throw new Error("aborted");
    });
    const res = await handler(new Request("http://x", { signal: controller.signal }), {});
    expect(res.status).toBe(499);
    expect(error).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("client aborted"));
  });
});

describe("error logging", () => {
  const secrets = [
    "sk-ant-api03-FAKEFAKEFAKE",
    "Bearer abc.def.ghi",
    "eyJhbGciOiJSUzI1NiJ9.eyJ1aWQiOiJ4In0.c2lnbmF0dXJl",
    "player@example.com",
    "-----BEGIN PRIVATE KEY-----\nMIIFAKE\n-----END PRIVATE KEY-----",
  ];

  afterEach(() => vi.restoreAllMocks());

  function logged(spy: { mock: { calls: unknown[][] } }) {
    return spy.mock.calls.flat().join(" ");
  }

  it("drops the message of an unexpected error: it could hold case or player text", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const response = errorResponse(new TypeError("정답은 SECRET_SOLUTION 입니다"), "trace-1");
    const text = logged(spy);
    expect(text).toContain("TypeError");
    expect(text).toContain("api-route.test");
    expect(text).not.toContain("SECRET_SOLUTION");
    expect(await response.text()).not.toContain("SECRET_SOLUTION");
  });

  it("keeps infrastructure error messages, without credentials or emails", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const error = Object.assign(new Error(`index needed ${secrets.join(" ")}`), { code: 9 });
    errorResponse(error, "trace-1b");
    const text = logged(spy);
    expect(text).toContain("code=9: index needed");
    for (const secret of secrets) expect(text).not.toContain(secret);
  });

  it("logs only the field paths of a schema error, never the values", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const parsed = z.object({ answer: z.number() }).safeParse({ answer: "PLAYER_ANSWER_TEXT" });
    errorResponse(parsed.error, "trace-1c");
    const text = logged(spy);
    expect(text).toContain("paths=answer");
    expect(text).not.toContain("PLAYER_ANSWER_TEXT");
  });

  it("does not copy other fields of an error object into the log", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const error = Object.assign(new Error("request failed"), { body: "PLAYER_ANSWER_TEXT" });
    errorResponse(error, "trace-2");
    errorResponse({ body: "PLAYER_ANSWER_TEXT" }, "trace-3");
    expect(logged(spy)).not.toContain("PLAYER_ANSWER_TEXT");
  });

  it("removes credentials from ApiError reasons", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    errorResponse(new ApiError("CONFLICT", undefined, `failed ${secrets[0]}`), "trace-4");
    expect(logged(warn)).not.toContain(secrets[0]);
  });
});

describe("Retry-After", () => {
  it("is sent only when the error carries it", () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const limited = new ApiError("RATE_LIMITED", undefined, "limit", { retryAfterSeconds: 42 });
    expect(errorResponse(limited, "trace-5").headers.get("retry-after")).toBe("42");
    expect(
      errorResponse(new ApiError("CONFLICT"), "trace-6").headers.get("retry-after"),
    ).toBeNull();
    vi.restoreAllMocks();
  });
});
