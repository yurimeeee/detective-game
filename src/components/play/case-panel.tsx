import Image from "next/image";

import { CaseMeta } from "@/components/case/case-meta";
import type { PublicCaseSummary } from "@/shared/case";

/** 공개 사건 정보만 표시한다. 진상·힌트 원문은 이 컴포넌트에 전달하지 않는다. */
export function CasePanel({ caseSummary }: { caseSummary: PublicCaseSummary }) {
  return (
    <div className="flex flex-col gap-3">
      {caseSummary.thumbnailUrl ? (
        <div className="relative aspect-video overflow-hidden rounded-lg">
          <Image
            src={caseSummary.thumbnailUrl}
            alt=""
            fill
            sizes="(min-width: 1024px) 22rem, 100vw"
            className="object-cover"
          />
        </div>
      ) : null}
      <h1 className="font-heading text-lg leading-snug font-bold break-keep">
        {caseSummary.title}
      </h1>
      <CaseMeta caseSummary={caseSummary} />
      <p className="text-sm leading-relaxed break-keep">{caseSummary.intro}</p>
    </div>
  );
}
