import Image from "next/image";
import Link from "next/link";

import { CaseMeta } from "@/components/case/case-meta";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { PublicCaseSummary } from "@/shared/case";

export function CaseCard({
  caseSummary,
  eager = false,
}: {
  caseSummary: PublicCaseSummary;
  /** 첫 화면에 보이는 카드는 지연 로딩하지 않는다(LCP). */
  eager?: boolean;
}) {
  return (
    <Card className="relative h-full transition-colors focus-within:ring-2 focus-within:ring-ring hover:bg-accent">
      {caseSummary.thumbnailUrl ? (
        <div className="relative -mt-(--card-spacing) aspect-video overflow-hidden rounded-t-xl">
          <Image
            src={caseSummary.thumbnailUrl}
            alt=""
            fill
            loading={eager ? "eager" : "lazy"}
            sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw"
            className="object-cover"
          />
        </div>
      ) : null}
      <CardHeader>
        <CardTitle className="text-base leading-snug break-keep">
          {/* 목록 페이지 h1 아래 카드 제목을 h2로 둬 스크린 리더의 제목 탐색을 지원한다. */}
          <h2>
            <Link
              href={`/cases/${caseSummary.id}`}
              className="outline-none after:absolute after:inset-0 after:content-['']"
            >
              {caseSummary.title}
            </Link>
          </h2>
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <p className="line-clamp-3 text-sm text-muted-foreground">{caseSummary.intro}</p>
        <CaseMeta caseSummary={caseSummary} />
      </CardContent>
    </Card>
  );
}

export function CaseCardSkeletonGrid({ count = 6 }: { count?: number }) {
  return (
    <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" aria-hidden="true">
      {Array.from({ length: count }, (_, i) => (
        <li key={i} className="h-44 animate-pulse rounded-xl bg-muted" />
      ))}
    </ul>
  );
}
