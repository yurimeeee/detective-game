import { describe, expect, it, vi } from "vitest";

import { isRetryableAuthError } from "@/lib/auth-errors";
import { retry } from "@/lib/retry";

const sleep = vi.fn(async () => {});

describe("retry", () => {
  it("retries retryable failures with exponential backoff", async () => {
    sleep.mockClear();
    const fn = vi
      .fn()
      .mockRejectedValueOnce({ code: "auth/network-request-failed" })
      .mockRejectedValueOnce({ code: "auth/network-request-failed" })
      .mockResolvedValue("ok");
    await expect(
      retry(fn, { attempts: 3, baseDelayMs: 100, shouldRetry: isRetryableAuthError, sleep }),
    ).resolves.toBe("ok");
    expect(sleep.mock.calls).toEqual([[100], [200]]);
  });

  it("stops immediately on non-retryable errors", async () => {
    const fn = vi.fn().mockRejectedValue({ code: "auth/operation-not-allowed" });
    await expect(
      retry(fn, { attempts: 3, baseDelayMs: 1, shouldRetry: isRetryableAuthError, sleep }),
    ).rejects.toEqual({ code: "auth/operation-not-allowed" });
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("throws the last error after exhausting attempts", async () => {
    const fn = vi.fn().mockRejectedValue({ code: "auth/network-request-failed" });
    await expect(retry(fn, { attempts: 2, baseDelayMs: 1, sleep })).rejects.toEqual({
      code: "auth/network-request-failed",
    });
    expect(fn).toHaveBeenCalledTimes(2);
  });
});
