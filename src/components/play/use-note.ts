"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { fetchNote, saveNote, type AuthFetch } from "@/features/session/session-api";
import { ClientApiError } from "@/lib/api-client";

export const NOTE_SAVE_DELAY_MS = 800;

export type NoteSaveStatus = "idle" | "saving" | "saved" | "error";

/**
 * 노트 불러오기와 자동 저장. 입력이 멈추면 저장하고, 저장은 한 번에 하나만 보내 늦게 도착한 옛 내용이
 * 새 내용을 덮어쓰지 않게 한다. 저장 중 들어온 입력도 입력이 멈춘 뒤 저장해 요청 수를 레이트 리밋 안에 둔다.
 * 불러오기에 실패하면 빈 내용으로 덮어쓰지 않도록 편집을 막는다.
 */
export function useNote(authFetch: AuthFetch, sessionId: string) {
  const [body, setBody] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [status, setStatus] = useState<NoteSaveStatus>("idle");
  const latest = useRef("");
  const saved = useRef("");
  const saving = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const flushRef = useRef<() => Promise<void>>(async () => {});

  const apply = useCallback((text: string) => {
    latest.current = text;
    saved.current = text;
    setBody(text);
    setLoaded(true);
    setLoadFailed(false);
  }, []);

  useEffect(() => {
    let active = true;
    fetchNote(authFetch, sessionId)
      .then((note) => {
        if (active) apply(note.body);
      })
      .catch(() => {
        if (active) setLoadFailed(true);
      });
    return () => {
      active = false;
    };
  }, [authFetch, sessionId, apply]);

  const reload = useCallback(async () => {
    setLoadFailed(false);
    try {
      apply((await fetchNote(authFetch, sessionId)).body);
    } catch {
      setLoadFailed(true);
    }
  }, [authFetch, sessionId, apply]);

  const flush = useCallback(async () => {
    clearTimeout(timer.current);
    if (saving.current || latest.current === saved.current) return;
    saving.current = true;
    setStatus("saving");
    const text = latest.current;
    try {
      await saveNote(authFetch, sessionId, text);
      saved.current = text;
      saving.current = false;
      if (latest.current === text) {
        setStatus("saved");
      } else {
        // 저장 중 새 입력이 있었다. 그 입력의 타이머는 flush가 건너뛰었으므로 다시 건다.
        clearTimeout(timer.current);
        timer.current = setTimeout(() => void flushRef.current(), NOTE_SAVE_DELAY_MS);
      }
    } catch (error) {
      saving.current = false;
      setStatus("error");
      // 한도에 걸린 경우 윈도우가 끝나면 스스로 다시 저장한다.
      if (error instanceof ClientApiError && error.retryAfterSeconds !== undefined) {
        clearTimeout(timer.current);
        timer.current = setTimeout(() => void flushRef.current(), error.retryAfterSeconds * 1000);
      }
    }
  }, [authFetch, sessionId]);

  useEffect(() => {
    flushRef.current = flush;
  }, [flush]);

  function change(text: string) {
    latest.current = text;
    setBody(text);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), NOTE_SAVE_DELAY_MS);
  }

  // 페이지를 떠날 때 아직 저장하지 않은 내용을 보낸다(새로고침·탭 전환·모바일 백그라운드).
  useEffect(() => {
    const leave = () => {
      if (document.visibilityState === "visible") return;
      if (latest.current === saved.current) return;
      clearTimeout(timer.current);
      const text = latest.current;
      saveNote(authFetch, sessionId, text, { keepalive: true }).then(
        () => {
          saved.current = text;
        },
        () => setStatus("error"),
      );
    };
    document.addEventListener("visibilitychange", leave);
    window.addEventListener("pagehide", leave);
    return () => {
      document.removeEventListener("visibilitychange", leave);
      window.removeEventListener("pagehide", leave);
      clearTimeout(timer.current);
      // 결과 화면으로 넘어가는 등 화면이 사라질 때도 입력을 잃지 않는다.
      if (latest.current !== saved.current) {
        saveNote(authFetch, sessionId, latest.current, { keepalive: true }).catch(() => {});
      }
    };
  }, [authFetch, sessionId]);

  return { body, loaded, loadFailed, status, change, flush, reload };
}
