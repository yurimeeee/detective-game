import Link from "next/link";

import { cn } from "@/lib/utils";
import {
  CASE_SORT_LABELS,
  CASE_SORTS,
  DIFFICULTIES,
  DIFFICULTY_LABELS,
  GENRE_LABELS,
  GENRES,
  type CaseListFilter,
} from "@/shared/case";

/** 현재 필터에 한 값을 바꾼 목록 주소. 기본값(전체·추천순)은 쿼리에서 뺀다. */
export function caseListHref(current: CaseListFilter, patch: Partial<CaseListFilter>): string {
  const next = { ...current, ...patch };
  const params = new URLSearchParams();
  if (next.genre) params.set("genre", next.genre);
  if (next.difficulty) params.set("difficulty", next.difficulty);
  if (next.sort && next.sort !== "recommended") params.set("sort", next.sort);
  const query = params.toString();
  return query ? `/cases?${query}` : "/cases";
}

type Option = { label: string; href: string; active: boolean };

function FilterGroup({ label, options }: { label: string; options: Option[] }) {
  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-3">
      <p className="w-12 shrink-0 text-xs font-semibold text-muted-foreground">{label}</p>
      <ul className="flex flex-wrap gap-2" aria-label={label}>
        {options.map((option) => (
          <li key={option.href}>
            <Link
              href={option.href}
              aria-current={option.active ? "true" : undefined}
              scroll={false}
              className={cn(
                "inline-flex h-9 items-center rounded-full border px-3.5 text-sm transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                option.active
                  ? "border-primary bg-primary font-semibold text-primary-foreground"
                  : "border-border text-foreground hover:bg-accent",
              )}
            >
              {option.label}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** 링크 기반 필터: 자바스크립트 없이도 동작하고, 주소를 공유하면 같은 목록이 열린다. */
export function CaseFilters({ current }: { current: CaseListFilter }) {
  const sort = current.sort ?? "recommended";
  return (
    <nav aria-label="사건 필터" className="flex flex-col gap-3">
      <FilterGroup
        label="장르"
        options={[
          {
            label: "전체",
            href: caseListHref(current, { genre: undefined }),
            active: !current.genre,
          },
          ...GENRES.map((g) => ({
            label: GENRE_LABELS[g],
            href: caseListHref(current, { genre: g }),
            active: current.genre === g,
          })),
        ]}
      />
      <FilterGroup
        label="난이도"
        options={[
          {
            label: "전체",
            href: caseListHref(current, { difficulty: undefined }),
            active: !current.difficulty,
          },
          ...DIFFICULTIES.map((d) => ({
            label: DIFFICULTY_LABELS[d],
            href: caseListHref(current, { difficulty: d }),
            active: current.difficulty === d,
          })),
        ]}
      />
      <FilterGroup
        label="정렬"
        options={CASE_SORTS.map((s) => ({
          label: CASE_SORT_LABELS[s],
          href: caseListHref(current, { sort: s }),
          active: sort === s,
        }))}
      />
    </nav>
  );
}

export function CaseFiltersSkeleton() {
  return (
    <div className="flex flex-col gap-3" aria-hidden="true">
      {[5, 4, 3].map((n, i) => (
        <div key={i} className="flex flex-wrap gap-2">
          {Array.from({ length: n }, (_, j) => (
            <span key={j} className="h-9 w-16 animate-pulse rounded-full bg-muted" />
          ))}
        </div>
      ))}
    </div>
  );
}
