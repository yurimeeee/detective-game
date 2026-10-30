import { Skeleton } from "@/components/ui/skeleton";

export function PlaySkeleton() {
  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-4 p-4" aria-busy="true">
      <span className="sr-only">게임을 불러오는 중입니다</span>
      <Skeleton className="h-10 w-full" />
      <Skeleton className="h-64 w-full" />
    </div>
  );
}
