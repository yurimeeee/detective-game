import { CaseCardSkeletonGrid } from "@/components/case/case-card";
import { PageContainer } from "@/components/layout/page-container";
import { Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <PageContainer className="flex flex-col gap-6" aria-busy="true">
      <span className="sr-only">사건 목록을 불러오는 중입니다</span>
      <Skeleton className="h-8 w-40" />
      <CaseCardSkeletonGrid />
    </PageContainer>
  );
}
