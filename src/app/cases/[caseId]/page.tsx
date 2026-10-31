import Image from "next/image";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { cache, Suspense } from "react";

import { CaseMeta } from "@/components/case/case-meta";
import { CaseActions } from "@/components/case/case-actions";
import { PageContainer } from "@/components/layout/page-container";
import { Skeleton } from "@/components/ui/skeleton";
import { getPublishedCase } from "@/server/repos/cases-repo";

// 메타데이터와 본문이 같은 요청에서 한 번만 조회하도록 묶는다. Firestore 클라이언트는 요청마다
// 난수를 쓰므로 connection()으로 사전 렌더링에서 제외하고 요청 시점에 조회한다.
const loadCase = cache(async (caseId: string) => {
  await connection();
  return getPublishedCase(caseId);
});

export async function generateMetadata({
  params,
}: PageProps<"/cases/[caseId]">): Promise<Metadata> {
  const found = await loadCase((await params).caseId);
  if (!found) return { title: "사건을 찾을 수 없습니다" };
  return { title: found.summary.title, description: found.summary.intro.slice(0, 120) };
}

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
  const found = await loadCase(caseId);
  if (!found) notFound();
  const caseSummary = found.summary;

  return (
    <article className="flex flex-col gap-6">
      {caseSummary.thumbnailUrl ? (
        <div className="relative aspect-video overflow-hidden rounded-xl">
          <Image
            src={caseSummary.thumbnailUrl}
            alt=""
            fill
            priority
            sizes="(min-width: 768px) 48rem, 100vw"
            className="object-cover"
          />
        </div>
      ) : null}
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
        <p className="leading-relaxed break-keep whitespace-pre-line">{caseSummary.intro}</p>
      </section>
      <div className="flex flex-col gap-2">
        <CaseActions caseId={caseSummary.id} />
        <p className="text-xs text-muted-foreground">
          시작하면 익명으로 로그인합니다. 기록은 이 브라우저에 저장된 로그인으로 이어집니다.
        </p>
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
