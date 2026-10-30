"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { useAuth } from "@/components/auth/auth-provider";
import { EmptyState } from "@/components/feedback/empty-state";
import { ErrorState } from "@/components/feedback/error-state";
import { ResultSkeleton } from "@/components/result/result-skeleton";
import { ResultView } from "@/components/result/result-view";
import { Button, buttonVariants } from "@/components/ui/button";
import { fetchSessionResult } from "@/features/session/session-api";
import { apiErrorMessage, ClientApiError, isNotFound } from "@/lib/api-client";
import type { SessionResult } from "@/shared/game";

type LoadResult =
  | { kind: "ready"; result: SessionResult }
  | { kind: "not-found" }
  | { kind: "not-ended" }
  | { kind: "error"; message: string };

/** 소유권은 브라우저의 익명 로그인으로만 증명되므로 클라이언트에서 불러온다. 진상은 서버 HTML에 없다. */
export function ResultLoader({ sessionId }: { sessionId: string }) {
  const { status, user, authFetch } = useAuth();
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState<{ key: string; value: LoadResult } | null>(null);
  const key = user ? `${user.uid}:${sessionId}:${attempt}` : null;

  useEffect(() => {
    if (!key) return;
    let cancelled = false;
    fetchSessionResult(authFetch, sessionId)
      .then((result): LoadResult => ({ kind: "ready", result }))
      .catch((error: unknown): LoadResult => {
        if (isNotFound(error)) return { kind: "not-found" };
        if (error instanceof ClientApiError && error.status === 403) return { kind: "not-ended" };
        return { kind: "error", message: apiErrorMessage(error) };
      })
      .then((value) => {
        if (!cancelled) setLoaded({ key, value });
      });
    return () => {
      cancelled = true;
    };
  }, [authFetch, key, sessionId]);

  if (status === "signed-out") return <ResultNotFound />;
  if (status === "error") {
    return <ErrorState description="로그인 상태를 확인할 수 없습니다. 새로고침해 주세요." />;
  }

  const current = loaded && loaded.key === key ? loaded.value : null;
  if (!current) return <ResultSkeleton />;
  switch (current.kind) {
    case "not-found":
      return <ResultNotFound />;
    case "not-ended":
      return (
        <EmptyState
          title="아직 진행 중인 사건입니다"
          description="사건을 해결하거나 포기한 뒤에 결과와 진상을 볼 수 있습니다."
          action={
            <Link href={`/play/${sessionId}`} className={buttonVariants({ size: "lg" })}>
              사건으로 돌아가기
            </Link>
          }
        />
      );
    case "error":
      return (
        <ErrorState
          description={current.message}
          action={
            <Button size="lg" onClick={() => setAttempt((n) => n + 1)}>
              다시 시도
            </Button>
          }
        />
      );
    case "ready":
      return <ResultView result={current.result} />;
  }
}

function ResultNotFound() {
  return (
    <EmptyState
      title="결과를 찾을 수 없습니다"
      description="주소가 잘못되었거나 다른 기기·브라우저에서 플레이한 세션입니다. 익명 플레이 기록은 시작한 브라우저에서만 볼 수 있습니다."
      action={
        <Link href="/cases" className={buttonVariants({ size: "lg" })}>
          사건 목록으로
        </Link>
      }
    />
  );
}
