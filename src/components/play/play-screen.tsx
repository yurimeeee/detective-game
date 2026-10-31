"use client";

import { useRouter } from "next/navigation";
import { useLayoutEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { useAuth } from "@/components/auth/auth-provider";
import { FeedbackButton } from "@/components/feedback/feedback-button";
import { CasePanel } from "@/components/play/case-panel";
import { GiveUpButton } from "@/components/play/give-up-button";
import { HintsPanel } from "@/components/play/hints-panel";
import { MessageList } from "@/components/play/message-list";
import { NotePanel } from "@/components/play/note-panel";
import { PlayStatus } from "@/components/play/play-status";
import { QuestionComposer } from "@/components/play/question-composer";
import { SessionEnded } from "@/components/play/session-ended";
import { SubmitPanel } from "@/components/play/submit-panel";
import { useHints } from "@/components/play/use-hints";
import { useNote } from "@/components/play/use-note";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { askQuestion, fetchOlderQuestions, fetchSessionView } from "@/features/session/session-api";
import { apiErrorMessage, ClientApiError, newRequestId } from "@/lib/api-client";
import {
  QUESTION_LIMIT,
  SUBMIT_ATTEMPT_LIMIT,
  isTerminalStatus,
  type SessionView,
  type SubmitAnswerResponse,
} from "@/shared/game";

/**
 * 플레이 화면. 데스크톱(lg 이상)은 사건 패널 + 대화 2패널, 모바일은 1컬럼에 입력창 하단 고정(ADR-013).
 * 힌트·노트는 데스크톱에서 사건 패널 아래, 모바일에서 바텀시트로 보여 주며 상태는 하나를 공유한다.
 */
export function PlayScreen({
  view,
  onSessionChanged,
}: {
  view: SessionView;
  /** 다른 탭에서 사건이 끝난 경우 등 서버 상태로 화면을 다시 불러온다. */
  onSessionChanged: () => void;
}) {
  const { session, case: caseSummary } = view;
  const { authFetch } = useAuth();
  const router = useRouter();
  const [questions, setQuestions] = useState(view.questions);
  const [nextCursor, setNextCursor] = useState(view.nextCursor);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [questionCount, setQuestionCount] = useState(session.questionCount);
  // 실패 후 같은 질문을 다시 보내면 같은 requestId를 쓴다(응답만 유실된 경우 재판정·중복 차감 방지).
  const unsent = useRef<{ text: string; requestId: string } | null>(null);
  const hints = useHints(authFetch, session.id, session.hintLevel, syncIfEnded);
  const note = useNote(authFetch, session.id);
  const [attemptCount, setAttemptCount] = useState(session.attemptCount);
  const [sheet, setSheet] = useState<"hints" | "note" | "submit" | null>(null);
  const logRef = useRef<HTMLDivElement>(null);
  // 이전 기록을 앞에 붙일 때 보던 위치를 유지하기 위한 스크롤 기준점
  const anchor = useRef<{ height: number; top: number } | null>(null);
  const lastId = questions.at(-1)?.id;

  useLayoutEffect(() => {
    const log = logRef.current;
    if (!log) return;
    if (anchor.current) {
      log.scrollTop = log.scrollHeight - anchor.current.height + anchor.current.top;
      anchor.current = null;
    }
  }, [questions]);

  useLayoutEffect(() => {
    // 처음 열 때와 새 질문이 뒤에 붙을 때 최신 질문으로 이동한다.
    const log = logRef.current;
    if (log) log.scrollTop = log.scrollHeight;
  }, [lastId]);

  async function loadOlder() {
    if (!nextCursor || !logRef.current) return;
    setLoadingOlder(true);
    try {
      const page = await fetchOlderQuestions(authFetch, session.id, nextCursor);
      anchor.current = { height: logRef.current.scrollHeight, top: logRef.current.scrollTop };
      setQuestions((prev) => [...page.questions, ...prev]);
      setNextCursor(page.nextCursor);
    } catch (error) {
      toast.error(apiErrorMessage(error));
    } finally {
      setLoadingOlder(false);
    }
  }

  /** 409를 받으면 다른 탭에서 사건이 끝났는지 확인하고, 끝났으면 종료 화면으로 바꾼다. */
  function syncIfEnded(error: unknown) {
    if (!(error instanceof ClientApiError) || error.status !== 409) return;
    fetchSessionView(authFetch, session.id)
      .then((latest) => {
        if (isTerminalStatus(latest.session.status)) onSessionChanged();
      })
      .catch(() => {});
  }

  function goToResult() {
    router.push(`/result/${session.id}`);
  }

  function handleGraded(result: SubmitAnswerResponse) {
    setAttemptCount(SUBMIT_ATTEMPT_LIMIT - result.attemptsRemaining);
    if (isTerminalStatus(result.status)) goToResult();
  }

  async function handleQuestion(text: string) {
    const requestId = unsent.current?.text === text ? unsent.current.requestId : newRequestId();
    unsent.current = { text, requestId };
    try {
      const answer = await askQuestion(authFetch, session.id, text, requestId);
      unsent.current = null;
      setQuestions((prev) =>
        prev.some((q) => q.id === answer.question.id) ? prev : [...prev, answer.question],
      );
      setQuestionCount(answer.questionCount);
      if (answer.hintLevel > hints.hintLevel) {
        toast.info(`질문 ${answer.questionCount}개를 채워 새 힌트가 열렸습니다.`);
        void hints.reload();
      }
      return true;
    } catch (error) {
      toast.error(apiErrorMessage(error));
      syncIfEnded(error);
      return false;
    }
  }

  const ended = isTerminalStatus(session.status) ? session.status : null;
  const hintsPanel = <HintsPanel {...hints} questionCount={questionCount} ended={ended !== null} />;
  const notePanel = <NotePanel {...note} />;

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
          <div className="flex flex-col items-start gap-2 pt-3">
            <CasePanel caseSummary={caseSummary} />
            <FeedbackButton sessionId={session.id} />
          </div>
        </details>
        <div className="hidden lg:block">
          <CasePanel caseSummary={caseSummary} />
          <div className="mt-6 flex flex-col gap-6 border-t border-border pt-5">
            <section className="flex flex-col gap-2">
              <h2 className="text-sm font-semibold">힌트</h2>
              {hintsPanel}
            </section>
            <section className="flex flex-col gap-2">
              <h2 className="text-sm font-semibold">추리 노트</h2>
              {notePanel}
            </section>
            <FeedbackButton sessionId={session.id} />
          </div>
        </div>
      </aside>

      <section
        aria-label="질문 대화"
        className="flex min-h-0 flex-col lg:rounded-xl lg:border lg:border-border"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-2">
          <PlayStatus
            questionCount={questionCount}
            hintLevel={hints.hintLevel}
            attemptCount={attemptCount}
          />
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="lg"
              className="lg:hidden"
              onClick={() => setSheet("hints")}
            >
              힌트
            </Button>
            <Button
              variant="outline"
              size="lg"
              className="lg:hidden"
              onClick={() => setSheet("note")}
            >
              노트
            </Button>
            {ended ? null : (
              <>
                <Button variant="outline" size="lg" onClick={() => setSheet("submit")}>
                  추리 제출
                </Button>
                <GiveUpButton
                  authFetch={authFetch}
                  sessionId={session.id}
                  onGaveUp={goToResult}
                  onConflict={syncIfEnded}
                />
              </>
            )}
          </div>
        </div>

        <div
          ref={logRef}
          role="log"
          aria-label="질문 기록"
          aria-live="polite"
          // 스크롤 영역을 키보드로도 스크롤할 수 있게 포커스 가능하게 둔다(WCAG 2.1.1).
          tabIndex={0}
          className="relative min-h-0 flex-1 overflow-y-auto px-4 py-4 outline-none focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset"
        >
          {nextCursor ? (
            <div className="mb-4 flex justify-center">
              <Button variant="ghost" size="sm" onClick={loadOlder} disabled={loadingOlder}>
                {loadingOlder ? "불러오는 중…" : "이전 질문 더 보기"}
              </Button>
            </div>
          ) : null}
          <MessageList messages={questions} startNumber={questionCount - questions.length + 1} />
        </div>

        <div className="sticky bottom-0 border-t border-border bg-background px-4 pt-3 pb-[max(0.75rem,var(--safe-bottom))] lg:rounded-b-xl">
          {ended ? (
            <SessionEnded sessionId={session.id} status={ended} />
          ) : (
            <QuestionComposer
              onSubmit={handleQuestion}
              disabled={questionCount >= QUESTION_LIMIT}
              disabledReason="질문 횟수를 모두 사용했습니다. 힌트나 추리 제출을 이용하세요."
            />
          )}
        </div>
      </section>

      <Sheet open={sheet === "hints"} onOpenChange={(open) => setSheet(open ? "hints" : null)}>
        <SheetContent>
          <SheetTitle>힌트</SheetTitle>
          {hintsPanel}
        </SheetContent>
      </Sheet>
      <Sheet open={sheet === "note"} onOpenChange={(open) => setSheet(open ? "note" : null)}>
        <SheetContent>
          <SheetTitle>추리 노트</SheetTitle>
          {notePanel}
        </SheetContent>
      </Sheet>
      <Sheet open={sheet === "submit"} onOpenChange={(open) => setSheet(open ? "submit" : null)}>
        <SheetContent className="sm:mx-auto sm:max-w-2xl">
          <SheetTitle>최종 추리 제출</SheetTitle>
          <SubmitPanel
            authFetch={authFetch}
            sessionId={session.id}
            attemptCount={attemptCount}
            keywordCount={caseSummary.keywordCount}
            onGraded={handleGraded}
            onConflict={syncIfEnded}
          />
        </SheetContent>
      </Sheet>
    </div>
  );
}
