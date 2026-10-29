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
  thumbnailUrl: z.url().optional(),
});
export type PublicCaseSummary = z.infer<typeof PublicCaseSummarySchema>;

/** 목록 필터(URL 쿼리). 알 수 없는 값은 STEP 06에서 400 처리한다. */
export const CaseListFilterSchema = z.object({
  genre: GenreSchema.optional(),
  difficulty: DifficultySchema.optional(),
});
export type CaseListFilter = z.infer<typeof CaseListFilterSchema>;
