import Link from "next/link";

import { FeedbackButton } from "@/components/feedback/feedback-button";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import {
  EARLY_HINT_COST,
  finalScore,
  SESSION_STATUS_LABELS,
  type SessionResult,
} from "@/shared/game";

export function ResultView({ result }: { result: SessionResult }) {
  const { session, case: caseSummary, score, solution, attempts } = result;
  const stats = [
    { label: "질문", value: session.questionCount },
    { label: "힌트", value: session.hintLevel },
    { label: "제출", value: session.attemptCount },
  ];

  return (
    <>
      <header className="flex flex-col gap-2">
        <p className="text-sm text-muted-foreground">{caseSummary.title}</p>
        <h1 className="font-heading text-2xl font-bold md:text-3xl">사건 결과</h1>
        <p role="status" className="text-sm font-semibold text-primary">
          {SESSION_STATUS_LABELS[session.status]}
        </p>
      </header>

      <section
        aria-labelledby="score-heading"
        className="flex flex-col gap-4 rounded-xl bg-card p-5"
      >
        <h2 id="score-heading" className="text-sm font-semibold text-primary">
          최종 점수
        </h2>
        {score === null ? (
          <p className="text-lg font-semibold">제출 기록 없음</p>
        ) : (
          <p className="text-4xl font-bold tabular-nums">
            {finalScore(score, session.earlyHintCount)}
            <span className="text-lg text-muted-foreground"> / 100</span>
          </p>
        )}
        {score !== null && session.earlyHintCount > 0 ? (
          <p className="text-sm text-muted-foreground">
            추리 {score}점에서 힌트를 미리 {session.earlyHintCount}번 열어{" "}
            {session.earlyHintCount * EARLY_HINT_COST}점이 깎였습니다.
          </p>
        ) : null}
        <dl className="grid grid-cols-3 gap-2 text-center">
          {stats.map((s) => (
            <div key={s.label} className="rounded-lg bg-background p-3">
              <dt className="text-xs text-muted-foreground">{s.label}</dt>
              <dd className="mt-1 font-semibold tabular-nums">{s.value}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section
        aria-labelledby="solution-heading"
        className="flex flex-col gap-2 rounded-xl border border-border p-5"
      >
        <h2 id="solution-heading" className="text-sm font-semibold text-primary">
          진상
        </h2>
        <p className="text-sm leading-relaxed break-words whitespace-pre-wrap">{solution}</p>
      </section>

      {attempts.length > 0 ? (
        <section aria-labelledby="attempts-heading" className="flex flex-col gap-3">
          <h2 id="attempts-heading" className="text-sm font-semibold text-primary">
            내 추리
          </h2>
          {attempts.map((attempt, index) => (
            <details key={attempt.id} className="rounded-xl border border-border p-4">
              <summary className="flex cursor-pointer items-center justify-between gap-2 rounded-md text-sm font-semibold">
                <span>{index + 1}번째 제출</span>
                <span className="tabular-nums">
                  {attempt.score}점 · {attempt.passed ? "정답" : "오답"}
                </span>
              </summary>
              <div className="flex flex-col gap-3 pt-3 text-sm">
                <p className="break-words whitespace-pre-wrap">{attempt.answer}</p>
                <ul className="flex flex-col gap-2">
                  {attempt.criteria.map((criterion) => (
                    <li key={criterion.description} className="rounded-md bg-card p-3">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge variant={criterion.met ? "default" : "outline"}>
                          {criterion.met ? "충족" : "미충족"}
                        </Badge>
                        <span className="text-xs text-muted-foreground tabular-nums">
                          {criterion.points}점{criterion.required ? " · 필수" : ""}
                        </span>
                      </div>
                      <p className="mt-1.5 font-medium break-words">{criterion.description}</p>
                      {criterion.rationale ? (
                        <p className="mt-1 break-words text-muted-foreground">
                          {criterion.rationale}
                        </p>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </div>
            </details>
          ))}
        </section>
      ) : null}

      <div className="flex flex-wrap gap-2">
        <Link href="/cases" className={buttonVariants({ size: "lg", className: "h-11 px-5" })}>
          다른 사건 보기
        </Link>
        <Link
          href="/history"
          className={buttonVariants({ variant: "outline", size: "lg", className: "h-11 px-5" })}
        >
          내 기록
        </Link>
        <FeedbackButton sessionId={session.id} className="h-11 px-5 text-sm" />
      </div>
    </>
  );
}
