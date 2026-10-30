"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { fetchHints, revealHint, type AuthFetch } from "@/features/session/session-api";
import { apiErrorMessage, ClientApiError, newRequestId } from "@/lib/api-client";
import type { PublicHint } from "@/shared/game";

/** 공개된 힌트 목록과 다음 단계 공개. 새로고침하면 서버에서 공개된 힌트만 다시 받는다. */
export function useHints(
  authFetch: AuthFetch,
  sessionId: string,
  initialLevel: number,
  onConflict: (error: unknown) => void,
) {
  const [hints, setHints] = useState<PublicHint[]>([]);
  const [hintLevel, setHintLevel] = useState(initialLevel);
  const [loadFailed, setLoadFailed] = useState(false);
  const [revealing, setRevealing] = useState(false);
  // 응답만 유실된 경우 같은 requestId로 재시도해 저장된 힌트를 받는다.
  const unsent = useRef<{ level: number; requestId: string } | null>(null);

  const reload = useCallback(async () => {
    setLoadFailed(false);
    try {
      const page = await fetchHints(authFetch, sessionId);
      setHints(page.hints);
      setHintLevel(page.hints.length);
    } catch {
      setLoadFailed(true);
    }
  }, [authFetch, sessionId]);

  useEffect(() => {
    if (initialLevel === 0) return;
    let active = true;
    fetchHints(authFetch, sessionId)
      .then((page) => {
        if (!active) return;
        setHints(page.hints);
        setHintLevel(page.hints.length);
      })
      .catch(() => {
        if (active) setLoadFailed(true);
      });
    return () => {
      active = false;
    };
  }, [authFetch, sessionId, initialLevel]);

  async function reveal() {
    const level = hintLevel + 1;
    const requestId = unsent.current?.level === level ? unsent.current.requestId : newRequestId();
    unsent.current = { level, requestId };
    setRevealing(true);
    try {
      const revealed = await revealHint(authFetch, sessionId, level, requestId);
      unsent.current = null;
      setHints((prev) => [...prev, { level: revealed.hintLevel, text: revealed.hintText }]);
      setHintLevel(revealed.hintLevel);
    } catch (error) {
      toast.error(apiErrorMessage(error));
      // 다른 탭에서 단계가 바뀐 경우 서버 기준으로 맞춘다.
      if (error instanceof ClientApiError && error.status === 409) await reload();
      onConflict(error);
    } finally {
      setRevealing(false);
    }
  }

  return { hints, hintLevel, loadFailed, revealing, reveal, reload };
}
