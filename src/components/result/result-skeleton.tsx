import { Skeleton } from "@/components/ui/skeleton";

export function ResultSkeleton() {
  return (
    <div className="flex flex-col gap-4" aria-busy="true">
      <span className="sr-only">결과를 불러오는 중입니다</span>
      <Skeleton className="h-9 w-40" />
      <Skeleton className="h-40 w-full" />
    </div>
  );
}
