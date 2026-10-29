import Link from "next/link";

import { EmptyState } from "@/components/feedback/empty-state";
import { PageContainer } from "@/components/layout/page-container";
import { buttonVariants } from "@/components/ui/button";

export default function NotFound() {
  return (
    <PageContainer>
      <EmptyState
        title="페이지를 찾을 수 없습니다"
        description="주소가 잘못되었거나 공개되지 않은 사건입니다."
        action={
          <Link href="/cases" className={buttonVariants({ size: "lg" })}>
            사건 목록으로
          </Link>
        }
      />
    </PageContainer>
  );
}
