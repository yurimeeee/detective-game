import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { CaseMeta } from "@/components/case/case-meta";
import { PreviewNotice } from "@/components/feedback/preview-notice";
import { PageContainer } from "@/components/layout/page-container";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { findPreviewCase } from "@/features/preview/placeholder-data";

export default function CaseDetailPage({ params }: PageProps<"/cases/[caseId]">) {
  return (
    <PageContainer className="flex max-w-3xl flex-col gap-6">
      <Link href="/cases" className="w-fit text-sm text-muted-foreground hover:text-foreground">
        ← 사건 목록
      </Link>
      <Suspense fallback={<CaseDetailSkeleton />}>
        <CaseDetail params={params} />
      </Suspense>
    </PageContainer>
  );
}

async function CaseDetail({ params }: Pick<PageProps<"/cases/[caseId]">, "params">) {
  const { caseId } = await params;
  const caseSummary = findPreviewCase(caseId);
  if (!caseSummary) notFound();

  return (
    <article className="flex flex-col gap-6">
      <header className="flex flex-col gap-3">
        <h1 className="font-heading text-2xl leading-snug font-bold break-keep md:text-3xl">
          {caseSummary.title}
        </h1>
        <CaseMeta caseSummary={caseSummary} />
      </header>
      <section aria-labelledby="intro-heading" className="rounded-xl bg-card p-5">
        <h2 id="intro-heading" className="mb-2 text-sm font-semibold text-primary">
          사건 개요
        </h2>
        <p className="leading-relaxed break-keep">{caseSummary.intro}</p>
      </section>
      <PreviewNotice>
        시작/이어하기는 익명 로그인·세션 연결(STEP 03, 07) 후 동작합니다.
      </PreviewNotice>
      <div className="flex flex-col gap-3 sm:flex-row">
        <Link
          href="/play/preview-session"
          className={buttonVariants({ size: "lg", className: "h-11 px-5 text-base" })}
        >
          사건 시작하기
        </Link>
      </div>
    </article>
  );
}

function CaseDetailSkeleton() {
  return (
    <div className="flex flex-col gap-4" aria-busy="true">
      <span className="sr-only">사건 정보를 불러오는 중입니다</span>
      <Skeleton className="h-9 w-3/4" />
      <Skeleton className="h-5 w-40" />
      <Skeleton className="h-32 w-full" />
    </div>
  );
}
