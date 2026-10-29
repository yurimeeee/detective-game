"use client";

import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { CasePanel } from "@/components/play/case-panel";
import { MessageList, type QuestionMessage } from "@/components/play/message-list";
import { PlayStatus } from "@/components/play/play-status";
import { QuestionComposer } from "@/components/play/question-composer";
import { Button } from "@/components/ui/button";
import type { PublicCaseSummary } from "@/shared/case";
import { QUESTION_LIMIT } from "@/shared/game";

type PlayScreenProps = {
  caseSummary: PublicCaseSummary;
  initialMessages: QuestionMessage[];
};

/**
 * 플레이 화면 골격. 데스크톱(lg 이상)은 사건 패널 + 대화 2패널, 모바일은 1컬럼에 입력창 하단 고정.
 * STEP 02에서는 서버 연동 없이 로컬 상태로만 동작한다.
 */
export function PlayScreen({ caseSummary, initialMessages }: PlayScreenProps) {
  const [messages, setMessages] = useState(initialMessages);
  const endRef = useRef<HTMLDivElement>(null);
  const questionCount = messages.length;

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [messages.length]);

  function handleSubmit(question: string) {
    setMessages((prev) => [
      ...prev,
      {
        id: `local-${prev.length + 1}`,
        question,
        verdict: "UNKNOWN",
        message: "미리보기 화면에서는 판정하지 않습니다.",
      },
    ]);
  }

  function notConnected() {
    toast.info("아직 연결되지 않은 기능입니다.");
  }

  return (
    <div className="mx-auto grid h-[calc(100dvh-var(--header-height))] w-full max-w-6xl grid-cols-1 grid-rows-[auto_minmax(0,1fr)] lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)] lg:grid-rows-1 lg:gap-6 lg:px-4 lg:py-6">
      <aside
        aria-label="사건 정보"
        className="border-b border-border lg:overflow-y-auto lg:rounded-xl lg:border lg:bg-card lg:p-5"
      >
        <details className="group px-4 py-3 lg:hidden">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-2 rounded-md py-1 text-sm font-semibold">
            <span className="truncate">{caseSummary.title}</span>
            <span className="shrink-0 text-xs text-muted-foreground group-open:hidden">
              사건 보기
            </span>
            <span className="hidden shrink-0 text-xs text-muted-foreground group-open:inline">
              접기
            </span>
          </summary>
          <div className="pt-3">
            <CasePanel caseSummary={caseSummary} />
          </div>
        </details>
        <div className="hidden lg:block">
          <CasePanel caseSummary={caseSummary} />
        </div>
      </aside>

      <section
        aria-label="질문 대화"
        className="flex min-h-0 flex-col lg:rounded-xl lg:border lg:border-border"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-2">
          <PlayStatus questionCount={questionCount} hintLevel={0} attemptCount={0} />
          <div className="flex gap-2">
            <Button variant="outline" size="lg" onClick={notConnected}>
              힌트
            </Button>
            <Button variant="outline" size="lg" onClick={notConnected}>
              추리 제출
            </Button>
          </div>
        </div>

        <div
          role="log"
          aria-label="질문 기록"
          aria-live="polite"
          className="relative min-h-0 flex-1 overflow-y-auto px-4 py-4"
        >
          <MessageList messages={messages} />
          <div ref={endRef} />
        </div>

        <div className="sticky bottom-0 border-t border-border bg-background px-4 pt-3 pb-[max(0.75rem,var(--safe-bottom))] lg:rounded-b-xl">
          <QuestionComposer
            onSubmit={handleSubmit}
            disabled={questionCount >= QUESTION_LIMIT}
            disabledReason="질문 횟수를 모두 사용했습니다. 힌트나 추리 제출을 이용하세요."
          />
        </div>
      </section>
    </div>
  );
}
