import type { Metadata } from "next";

import { CaseCard } from "@/components/case/case-card";
import { EmptyState } from "@/components/feedback/empty-state";
import { PreviewNotice } from "@/components/feedback/preview-notice";
import { PageContainer } from "@/components/layout/page-container";
import { PREVIEW_CASES } from "@/features/preview/placeholder-data";

export const metadata: Metadata = { title: "사건 목록" };

export default function CasesPage() {
  const cases = PREVIEW_CASES;

  return (
    <PageContainer className="flex flex-col gap-6">
      <header className="flex flex-col gap-2">
        <h1 className="font-heading text-2xl font-bold md:text-3xl">사건 목록</h1>
        <p className="text-sm text-muted-foreground">
          장르와 난이도 필터는 사건 데이터 연결과 함께 제공됩니다.
        </p>
        <PreviewNotice />
      </header>

      {cases.length === 0 ? (
        <EmptyState
          title="공개된 사건이 없습니다"
          description="검수를 마친 사건이 곧 추가됩니다."
        />
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {cases.map((c) => (
            <li key={c.id}>
              <CaseCard caseSummary={c} />
            </li>
          ))}
        </ul>
      )}
    </PageContainer>
  );
}
