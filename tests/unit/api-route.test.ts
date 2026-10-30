import { afterEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "@/server/http/api-error";
import { getTraceId, withApi } from "@/server/http/route";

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
