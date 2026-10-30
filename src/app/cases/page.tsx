import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";

import { CaseCard, CaseCardSkeletonGrid } from "@/components/case/case-card";
import { CaseFilters, CaseFiltersSkeleton } from "@/components/case/case-filters";
import { EmptyState } from "@/components/feedback/empty-state";
import { PageContainer } from "@/components/layout/page-container";
import { buttonVariants } from "@/components/ui/button";
import { listPublishedCases } from "@/server/repos/cases-repo";
import { parseCaseListQuery } from "@/shared/case";

export const metadata: Metadata = { title: "사건 목록" };

export default function CasesPage({ searchParams }: PageProps<"/cases">) {
  return (
    <PageContainer className="flex flex-col gap-6">
      <header className="flex flex-col gap-2">
        <h1 className="font-heading text-2xl font-bold md:text-3xl">사건 목록</h1>
        <p className="text-sm text-muted-foreground">
          검수를 마친 사건만 공개됩니다. 장르와 난이도로 골라 보세요.{" "}
          <Link href="/history" className="font-medium text-primary underline underline-offset-4">
            내 기록
          </Link>
        </p>
      </header>
      <Suspense
        fallback={
          <div className="flex flex-col gap-6" aria-busy="true">
            <span className="sr-only">사건 목록을 불러오는 중입니다</span>
            <CaseFiltersSkeleton />
            <CaseCardSkeletonGrid />
          </div>
        }
      >
        <CaseList searchParams={searchParams} />
      </Suspense>
    </PageContainer>
  );
}

const resetLink = (
  <Link href="/cases" className={buttonVariants({ size: "lg", variant: "outline" })}>
    필터 초기화
  </Link>
);

async function CaseList({ searchParams }: Pick<PageProps<"/cases">, "searchParams">) {
  const query = parseCaseListQuery(await searchParams);
  if (!query.success) {
    return (
      <EmptyState
        title="필터 값이 올바르지 않습니다"
        description="주소의 장르·난이도·정렬 값을 확인하거나 필터를 초기화해 주세요."
        action={resetLink}
      />
    );
  }

  const filter = query.data;
  // Firestore 클라이언트는 요청마다 난수를 쓰므로 사전 렌더링에서 제외하고 요청 시점에 조회한다.
  await connection();
  const cases = await listPublishedCases(filter);
  const filtered = Boolean(filter.genre || filter.difficulty);

  return (
    <div className="flex flex-col gap-6">
      <CaseFilters current={filter} />
      <p className="text-sm text-muted-foreground" role="status">
        사건 {cases.length}개
      </p>
      {cases.length === 0 ? (
        filtered ? (
          <EmptyState
            title="조건에 맞는 사건이 없습니다"
            description="다른 장르나 난이도를 골라 보세요."
            action={resetLink}
          />
        ) : (
          <EmptyState
            title="공개된 사건이 없습니다"
            description="검수를 마친 사건이 곧 추가됩니다."
          />
        )
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {cases.map((c) => (
            <li key={c.id}>
              <CaseCard caseSummary={c} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
