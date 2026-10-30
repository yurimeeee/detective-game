import Link from "next/link";

import { buttonVariants } from "@/components/ui/button";
import type { SessionStatus } from "@/shared/game";

const ENDED_MESSAGES: Record<Exclude<SessionStatus, "IN_PROGRESS">, string> = {
  SOLVED: "사건을 해결했습니다.",
  FAILED: "제출 기회를 모두 사용해 사건이 종료되었습니다.",
  GAVE_UP: "포기한 사건입니다.",
  EXPIRED: "7일 동안 활동이 없어 세션이 만료되었습니다.",
};

/** 종료된 세션에서 입력창 대신 보여 주는 안내와 다음 행동. */
export function SessionEnded({
  sessionId,
  status,
}: {
  sessionId: string;
  status: Exclude<SessionStatus, "IN_PROGRESS">;
}) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <p className="text-sm font-semibold" role="status">
        {ENDED_MESSAGES[status]}
      </p>
      <div className="flex gap-2">
        <Link href={`/result/${sessionId}`} className={buttonVariants({ size: "lg" })}>
          결과 보기
        </Link>
        <Link href="/cases" className={buttonVariants({ size: "lg", variant: "outline" })}>
          다른 사건
        </Link>
      </div>
    </div>
  );
}
