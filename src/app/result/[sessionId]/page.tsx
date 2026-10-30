import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { PageContainer } from "@/components/layout/page-container";
import { ResultLoader } from "@/components/result/result-loader";
import { ResultSkeleton } from "@/components/result/result-skeleton";
import { DocIdSchema } from "@/shared/ids";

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
  const { sessionId } = await params;
  if (!DocIdSchema.safeParse(sessionId).success) notFound();
  return <ResultLoader sessionId={sessionId} />;
}
