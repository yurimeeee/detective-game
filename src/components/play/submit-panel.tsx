"use client";

import { useId, useRef, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { submitAnswer, type AuthFetch } from "@/features/session/session-api";
import { apiErrorMessage, newRequestId } from "@/lib/api-client";
import {
  ANSWER_MAX_LENGTH,
  isTerminalStatus,
  SUBMIT_ATTEMPT_LIMIT,
  type SubmitAnswerResponse,
} from "@/shared/game";

type SubmitPanelProps = {
  authFetch: AuthFetch;
  sessionId: string;
  attemptCount: number;
  keywordCount: number;
  onGraded: (result: SubmitAnswerResponse) => void;
  onConflict: (error: unknown) => void;
};

/** 최종 추리 입력. 실패하면 내용을 유지하고, 같은 내용을 다시 보내면 같은 requestId를 쓴다. */
export function SubmitPanel({
  authFetch,
  sessionId,
  attemptCount,
  keywordCount,
  onGraded,
  onConflict,
}: SubmitPanelProps) {
  const [answer, setAnswer] = useState("");
  const [pending, setPending] = useState(false);
  const [last, setLast] = useState<SubmitAnswerResponse | null>(null);
  const unsent = useRef<{ text: string; requestId: string } | null>(null);
  const inputId = useId();
  const trimmed = answer.trim();

  async function submit() {
    if (!trimmed || pending) return;
    const requestId = unsent.current?.text === trimmed ? unsent.current.requestId : newRequestId();
    unsent.current = { text: trimmed, requestId };
    setPending(true);
    try {
      const result = await submitAnswer(authFetch, sessionId, trimmed, requestId);
      unsent.current = null;
      setLast(result);
      if (!isTerminalStatus(result.status)) setAnswer("");
      onGraded(result);
    } catch (error) {
      toast.error(apiErrorMessage(error));
      onConflict(error);
    } finally {
      setPending(false);
    }
  }

  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <p className="text-sm text-muted-foreground">
        사건의 진상을 설명해 주세요. 핵심 키워드 {keywordCount}개를 모두 짚고 80점 이상이면
        정답입니다. (제출 {attemptCount}/{SUBMIT_ATTEMPT_LIMIT})
      </p>
      {last ? (
        <div role="status" className="rounded-md bg-accent px-3 py-2 text-sm">
          <p className="font-semibold tabular-nums">직전 제출 {last.score}점</p>
          <p>{last.feedback}</p>
        </div>
      ) : null}
      <label htmlFor={inputId} className="sr-only">
        최종 추리 입력
      </label>
      <Textarea
        id={inputId}
        value={answer}
        onChange={(e) => setAnswer(e.target.value)}
        maxLength={ANSWER_MAX_LENGTH}
        rows={6}
        readOnly={pending}
        className="min-h-32 resize-y text-base"
      />
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs text-muted-foreground tabular-nums">
          {answer.length}/{ANSWER_MAX_LENGTH}
        </span>
        <Button type="submit" size="lg" disabled={!trimmed || pending}>
          {pending ? "채점 중…" : "제출하기"}
        </Button>
      </div>
    </form>
  );
}
