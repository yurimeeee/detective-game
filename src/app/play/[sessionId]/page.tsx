import type { Metadata } from "next";
import { Suspense } from "react";

import { PlayScreen } from "@/components/play/play-screen";
import { Skeleton } from "@/components/ui/skeleton";
import { PREVIEW_CASES, PREVIEW_MESSAGES } from "@/features/preview/placeholder-data";

export const metadata: Metadata = { title: "플레이" };

export default function PlayPage({ params }: PageProps<"/play/[sessionId]">) {
  return (
    <Suspense fallback={<PlaySkeleton />}>
      <PlayContent params={params} />
    </Suspense>
  );
}

async function PlayContent({ params }: Pick<PageProps<"/play/[sessionId]">, "params">) {
  // STEP 07에서 sessionId로 소유권 검증 후 세션을 조회한다. 지금은 미리보기 데이터만 사용.
  await params;
  return <PlayScreen caseSummary={PREVIEW_CASES[1]} initialMessages={PREVIEW_MESSAGES} />;
}

function PlaySkeleton() {
  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-4 p-4" aria-busy="true">
      <span className="sr-only">게임을 불러오는 중입니다</span>
      <Skeleton className="h-10 w-full" />
      <Skeleton className="h-64 w-full" />
    </div>
  );
}
