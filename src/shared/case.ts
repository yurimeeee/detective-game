import { z } from "zod";

import { CaseIdSchema } from "@/shared/ids";

/** 공개 사건 메타데이터와 스키마. 공개(클라이언트 전송 가능) 정보만 둔다. */
export const GENRES = ["mystery", "crime", "horror", "everyday"] as const;
export const GenreSchema = z.enum(GENRES);
export type Genre = z.infer<typeof GenreSchema>;

export const GENRE_LABELS: Record<Genre, string> = {
  mystery: "미스터리",
  crime: "범죄",
  horror: "호러",
  everyday: "일상",
};

export const DIFFICULTIES = ["easy", "medium", "hard"] as const;
export const DifficultySchema = z.enum(DIFFICULTIES);
export type Difficulty = z.infer<typeof DifficultySchema>;

export const DIFFICULTY_LABELS: Record<Difficulty, string> = {
  easy: "쉬움",
  medium: "보통",
  hard: "어려움",
};

/**
 * API로 내려가는 공개 사건. z.object는 정의되지 않은 키를 제거하므로,
 * 저장 문서에 실수로 비공개 필드가 섞여도 이 스키마를 통과하면 응답에서 빠진다.
 */
export const PublicCaseSummarySchema = z.object({
  id: CaseIdSchema,
  title: z.string().min(1).max(100),
  intro: z.string().min(1).max(2000),
  genre: GenreSchema,
  difficulty: DifficultySchema,
  estimatedMinutes: z.number().int().min(1).max(240),
  /** 맞혀야 할 핵심 키워드 개수(루브릭 필수 항목 수). 내용은 공개하지 않는다. */
  keywordCount: z.number().int().min(1).max(10),
  /** public/case-images 아래의 공개 이미지 경로. 진상을 드러내지 않는 그림만 쓴다. */
  thumbnailUrl: z
    .string()
    .regex(/^\/case-images\/[a-z0-9-]+\.jpg$/)
    .optional(),
});
export type PublicCaseSummary = z.infer<typeof PublicCaseSummarySchema>;

export const CASE_SORTS = ["recommended", "easy-first", "short-first"] as const;
export const CaseSortSchema = z.enum(CASE_SORTS);
export type CaseSort = z.infer<typeof CaseSortSchema>;

export const CASE_SORT_LABELS: Record<CaseSort, string> = {
  recommended: "추천순",
  "easy-first": "쉬운 순",
  "short-first": "짧은 순",
};

/** 목록 필터·정렬(URL 쿼리). 값이 없으면 전체·추천순. */
export const CaseListFilterSchema = z.object({
  genre: GenreSchema.optional(),
  difficulty: DifficultySchema.optional(),
  sort: CaseSortSchema.optional(),
});
export type CaseListFilter = z.infer<typeof CaseListFilterSchema>;

type RawQuery = Record<string, string | string[] | undefined> | URLSearchParams;

/**
 * URL 쿼리 → 목록 필터. 빈 값은 '전체'로 보고, 같은 키가 여러 번 오거나 알 수 없는 값이면 실패한다.
 * 필터와 무관한 키(utm 등)는 무시한다.
 */
export function parseCaseListQuery(raw: RawQuery) {
  const pick = (key: keyof CaseListFilter): string | string[] | undefined => {
    if (raw instanceof URLSearchParams) {
      const all = raw.getAll(key);
      return all.length > 1 ? all : all[0];
    }
    return raw[key];
  };
  const input: Record<string, unknown> = {};
  for (const key of ["genre", "difficulty", "sort"] as const) {
    const value = pick(key);
    if (value !== undefined && value !== "") input[key] = value;
  }
  return CaseListFilterSchema.safeParse(input);
}

const DIFFICULTY_RANK: Record<Difficulty, number> = { easy: 0, medium: 1, hard: 2 };

/** 저장 순서(sortOrder)로 받은 목록을 정렬한다. 같은 값이면 원래 순서를 유지한다(안정 정렬). */
export function sortCases<T extends PublicCaseSummary>(
  cases: T[],
  sort: CaseSort = "recommended",
): T[] {
  if (sort === "recommended") return cases;
  const key =
    sort === "easy-first" ? (c: T) => DIFFICULTY_RANK[c.difficulty] : (c: T) => c.estimatedMinutes;
  return cases.toSorted((a, b) => key(a) - key(b));
}
