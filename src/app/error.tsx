"use client";

import { useEffect } from "react";

import { ErrorState } from "@/components/feedback/error-state";
import { PageContainer } from "@/components/layout/page-container";
import { Button } from "@/components/ui/button";

export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    // 오류 원문은 화면에 노출하지 않는다. 로깅 연동은 STEP 11.
    console.error(error);
  }, [error]);

  return (
    <PageContainer>
      <ErrorState
        description="일시적인 오류일 수 있습니다. 다시 시도해 주세요."
        action={
          <Button size="lg" onClick={() => retry()}>
            다시 시도
          </Button>
        }
      />
    </PageContainer>
  );
}
