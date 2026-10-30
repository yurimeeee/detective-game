"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { useAuth } from "@/components/auth/auth-provider";
import { EmptyState } from "@/components/feedback/empty-state";
import { ErrorState } from "@/components/feedback/error-state";
import { PageContainer } from "@/components/layout/page-container";
import { PlayScreen } from "@/components/play/play-screen";
import { PlaySkeleton } from "@/components/play/play-skeleton";
import { Button, buttonVariants } from "@/components/ui/button";
import { fetchSessionView } from "@/features/session/session-api";
import { apiErrorMessage, isNotFound } from "@/lib/api-client";
import type { SessionView } from "@/shared/game";

type LoadResult =
  { kind: "ready"; view: SessionView } | { kind: "not-found" } | { kind: "error"; message: string };

/**
 * 세션은 브라우저에 저장된 익명 로그인으로만 소유권을 증명할 수 있어 클라이언트에서 불러온다.
 * 새로고침하면 로그인 복원 → 세션 재조회로 화면을 복구한다. 로그인이 없으면 새 계정을 만들지 않는다
 * (새 익명 계정은 이 세션의 소유자가 아니므로).
 */
export function PlayLoader({ sessionId }: { sessionId: string }) {
  const { status, user, authFetch } = useAuth();
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ key: string; value: LoadResult } | null>(null);
  // 토큰 갱신마다 다시 불러오지 않도록 사용자·세션·재시도 횟수가 바뀔 때만 조회한다.
  const key = user ? `${user.uid}:${sessionId}:${attempt}` : null;

  useEffect(() => {
    if (!key) return;
    let cancelled = false;
    fetchSessionView(authFetch, sessionId)
      .then((view) => ({ kind: "ready", view }) as const)
      .catch((error: unknown) =>
        isNotFound(error)
          ? ({ kind: "not-found" } as const)
          : ({ kind: "error", message: apiErrorMessage(error) } as const),
      )
      .then((value) => {
        if (!cancelled) setResult({ key, value });
      });
    return () => {
      cancelled = true;
    };
  }, [authFetch, key, sessionId]);

  if (status === "signed-out") return <SessionNotFound />;
  if (status === "error") {
    return (
      <PageContainer>
        <ErrorState description="로그인 상태를 확인할 수 없습니다. 새로고침해 주세요." />
      </PageContainer>
    );
  }

  const current = result && result.key === key ? result.value : null;
  if (!current) return <PlaySkeleton />;
  switch (current.kind) {
    case "not-found":
      return <SessionNotFound />;
    case "error":
      return (
        <PageContainer>
          <ErrorState
            description={current.message}
            action={
              <Button size="lg" onClick={() => setAttempt((n) => n + 1)}>
                다시 시도
              </Button>
            }
          />
        </PageContainer>
      );
    case "ready":
      return (
        <PlayScreen
          key={key}
          view={current.view}
          onSessionChanged={() => setAttempt((n) => n + 1)}
        />
      );
  }
}

function SessionNotFound() {
  return (
    <PageContainer>
      <EmptyState
        title="세션을 찾을 수 없습니다"
        description="주소가 잘못되었거나 다른 기기·브라우저에서 시작한 세션입니다. 익명 플레이 기록은 시작한 브라우저에서만 이어 할 수 있습니다."
        action={
          <Link href="/cases" className={buttonVariants({ size: "lg" })}>
            사건 목록으로
          </Link>
        }
      />
    </PageContainer>
  );
}
