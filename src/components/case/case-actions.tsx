"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { useAuth } from "@/components/auth/auth-provider";
import { Button } from "@/components/ui/button";
import { fetchActiveSession, startSession } from "@/features/session/session-api";
import { ClientApiError, apiErrorMessage } from "@/lib/api-client";
import { authErrorMessage } from "@/lib/auth-errors";
import { QUESTION_LIMIT, type PublicSession } from "@/shared/game";

/**
 * 사건 상세의 시작/이어하기. 이미 로그인한 사용자는 진행 중 세션을 확인해 '이어하기'를 보여 준다.
 * 어느 쪽이든 POST /api/sessions가 같은 사건의 진행 중 세션을 돌려주므로 결과는 같다(ADR-019).
 */
export function CaseActions({ caseId }: { caseId: string }) {
  const { status, user, ensureSignedIn, authFetch } = useAuth();
  const router = useRouter();
  const [pending, setPending] = useState(false);
  // 확인한 결과를 사용자·사건과 함께 저장해, 다른 사용자로 바뀌면 이전 결과를 쓰지 않는다.
  const [lookup, setLookup] = useState<{ key: string; session: PublicSession | null } | null>(null);
  const lookupKey = user ? `${user.uid}:${caseId}` : null;

  useEffect(() => {
    if (!lookupKey) return;
    let cancelled = false;
    fetchActiveSession(authFetch, caseId)
      .then(({ session }) => {
        if (!cancelled) setLookup({ key: lookupKey, session });
      })
      .catch(() => {
        // 조회 실패는 시작 버튼으로 대체한다(시작 요청이 진행 중 세션을 돌려준다).
        if (!cancelled) setLookup({ key: lookupKey, session: null });
      });
    return () => {
      cancelled = true;
    };
  }, [authFetch, caseId, lookupKey]);

  const active = lookup?.key === lookupKey ? lookup.session : null;
  const checking = status === "loading" || (lookupKey !== null && lookup?.key !== lookupKey);

  async function start() {
    setPending(true);
    try {
      await ensureSignedIn();
      const { session } = await startSession(authFetch, caseId);
      router.push(`/play/${session.id}`);
    } catch (error) {
      const message =
        error instanceof ClientApiError || error instanceof TypeError
          ? apiErrorMessage(error)
          : authErrorMessage(error);
      toast.error(message, { action: { label: "다시 시도", onClick: () => void start() } });
      setPending(false);
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <Button
        size="lg"
        className="h-11 px-5 text-base"
        onClick={start}
        disabled={pending || checking || status === "error"}
      >
        {pending ? "준비 중…" : active ? "이어하기" : "사건 시작하기"}
      </Button>
      {active ? (
        <p className="text-xs text-muted-foreground">
          진행 중 · 질문 {active.questionCount}/{QUESTION_LIMIT}
        </p>
      ) : null}
    </div>
  );
}
