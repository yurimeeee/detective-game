import type { Metadata } from "next";

import { PageContainer } from "@/components/layout/page-container";
import { HistoryList } from "@/components/result/history-list";

export const metadata: Metadata = { title: "내 기록" };

export default function HistoryPage() {
  return (
    <PageContainer className="flex max-w-3xl flex-col gap-6">
      <h1 className="font-heading text-2xl font-bold md:text-3xl">내 기록</h1>
      <HistoryList />
    </PageContainer>
  );
}
