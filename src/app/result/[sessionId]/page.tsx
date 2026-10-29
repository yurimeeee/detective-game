import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { PreviewNotice } from "@/components/feedback/preview-notice";
import { PageContainer } from "@/components/layout/page-container";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

export const metadata: Metadata = { title: "결과" };

export default function ResultPage({ params }: PageProps<"/result/[sessionId]">) {
  return (
    <PageContainer className="flex max-w-3xl flex-col gap-6">
      <Suspense fallback={<ResultSkeleton />}>
        <ResultContent params={params} />
      </Suspense>
    </PageContainer>
  );
}

async function ResultContent({ params }: Pick<PageProps<"/result/[sessionId]">, "params">) {
  // STEP 10: 종료 상태 세션에서만 서버가 점수·진상을 반환한다.
  await params;
  const stats = [
    { label: "질문", value: "-" },
    { label: "힌트", value: "-" },
    { label: "제출", value: "-" },
  ];

  return (
    <>
      <header className="flex flex-col gap-2">
        <h1 className="font-heading text-2xl font-bold md:text-3xl">사건 결과</h1>
        <PreviewNotice>점수와 진상은 세션 종료 후 서버에서만 제공됩니다(STEP 10).</PreviewNotice>
      </header>

      <section
        aria-labelledby="score-heading"
        className="flex flex-col gap-4 rounded-xl bg-card p-5"
      >
        <h2 id="score-heading" className="text-sm font-semibold text-primary">
          최종 점수
        </h2>
        <p className="text-4xl font-bold tabular-nums">
          --<span className="text-lg text-muted-foreground"> / 100</span>
        </p>
        <dl className="grid grid-cols-3 gap-2 text-center">
          {stats.map((s) => (
            <div key={s.label} className="rounded-lg bg-background p-3">
              <dt className="text-xs text-muted-foreground">{s.label}</dt>
              <dd className="mt-1 font-semibold">{s.value}</dd>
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
        <p className="text-sm text-muted-foreground">세션이 종료되면 이곳에 진상이 공개됩니다.</p>
      </section>

      <Link
        href="/cases"
        className={buttonVariants({ variant: "outline", size: "lg", className: "h-11 w-fit px-5" })}
      >
        다른 사건 보기
      </Link>
    </>
  );
}

function ResultSkeleton() {
  return (
    <div className="flex flex-col gap-4" aria-busy="true">
      <span className="sr-only">결과를 불러오는 중입니다</span>
      <Skeleton className="h-9 w-40" />
      <Skeleton className="h-40 w-full" />
    </div>
  );
}
