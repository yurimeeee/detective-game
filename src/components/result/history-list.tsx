"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { useAuth } from "@/components/auth/auth-provider";
import { EmptyState } from "@/components/feedback/empty-state";
import { ErrorState } from "@/components/feedback/error-state";
import { ResultSkeleton } from "@/components/result/result-skeleton";
import { Button, buttonVariants } from "@/components/ui/button";
import { fetchSessionRecords } from "@/features/session/session-api";
import { apiErrorMessage } from "@/lib/api-client";
import { finalScore } from "@/shared/game";
import { isTerminalStatus, SESSION_STATUS_LABELS, type SessionRecord } from "@/shared/game";

type LoadResult = { kind: "ready"; records: SessionRecord[] } | { kind: "error"; message: string };

/** 본인 플레이 기록. 익명 로그인이 없으면 새 계정을 만들지 않고 빈 상태를 보여 준다. */
export function HistoryList() {
  const { status, user, authFetch } = useAuth();
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState<{ key: string; value: LoadResult } | null>(null);
  const key = user ? `${user.uid}:${attempt}` : null;

  useEffect(() => {
    if (!key) return;
    let cancelled = false;
    fetchSessionRecords(authFetch)
      .then((page): LoadResult => ({ kind: "ready", records: page.sessions }))
      .catch((error: unknown): LoadResult => ({ kind: "error", message: apiErrorMessage(error) }))
      .then((value) => {
        if (!cancelled) setLoaded({ key, value });
      });
    return () => {
      cancelled = true;
    };
  }, [authFetch, key]);

  const empty = (
    <EmptyState
      title="아직 플레이 기록이 없습니다"
      description="익명 플레이 기록은 시작한 브라우저에서만 볼 수 있습니다."
      action={
        <Link href="/cases" className={buttonVariants({ size: "lg" })}>
          사건 둘러보기
        </Link>
      }
    />
  );

  if (status === "signed-out") return empty;
  if (status === "error") {
    return <ErrorState description="로그인 상태를 확인할 수 없습니다. 새로고침해 주세요." />;
  }
  const current = loaded && loaded.key === key ? loaded.value : null;
  if (!current) return <ResultSkeleton />;
  if (current.kind === "error") {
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
  }
  if (current.records.length === 0) return empty;

  return (
    <ul className="flex flex-col gap-3">
      {current.records.map((record) => {
        const ended = isTerminalStatus(record.status);
        return (
          <li key={record.id}>
            <Link
              href={ended ? `/result/${record.id}` : `/play/${record.id}`}
              className="flex flex-col gap-1 rounded-xl border border-border p-4 transition-colors hover:bg-accent"
            >
              <span className="font-semibold break-keep">{record.caseTitle}</span>
              <span className="text-sm text-muted-foreground tabular-nums">
                {SESSION_STATUS_LABELS[record.status]}
                {record.score === null
                  ? ""
                  : ` · 최종 ${finalScore(record.score, record.earlyHintCount)}점`}
                {` · 질문 ${record.questionCount}개`}
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
