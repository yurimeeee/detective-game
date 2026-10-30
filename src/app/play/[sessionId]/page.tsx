import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { PlayLoader } from "@/components/play/play-loader";
import { PlaySkeleton } from "@/components/play/play-skeleton";
import { DocIdSchema } from "@/shared/ids";

export const metadata: Metadata = { title: "플레이" };

export default function PlayPage({ params }: PageProps<"/play/[sessionId]">) {
  return (
    <Suspense fallback={<PlaySkeleton />}>
      <PlayContent params={params} />
    </Suspense>
  );
}

async function PlayContent({ params }: Pick<PageProps<"/play/[sessionId]">, "params">) {
  const { sessionId } = await params;
  // 형식이 잘못된 ID는 API를 부르지 않고 404. 소유권은 클라이언트가 토큰으로 API에서 확인한다.
  if (!DocIdSchema.safeParse(sessionId).success) notFound();
  return <PlayLoader sessionId={sessionId} />;
}
