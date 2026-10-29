/** 공개 사건 메타데이터 라벨. 공개(클라이언트 전송 가능) 정보만 둔다. */
export const GENRES = ["mystery", "crime", "horror", "everyday"] as const;
export type Genre = (typeof GENRES)[number];

export const GENRE_LABELS: Record<Genre, string> = {
  mystery: "미스터리",
  crime: "범죄",
  horror: "호러",
  everyday: "일상",
};

export const DIFFICULTIES = ["easy", "medium", "hard"] as const;
export type Difficulty = (typeof DIFFICULTIES)[number];

export const DIFFICULTY_LABELS: Record<Difficulty, string> = {
  easy: "쉬움",
  medium: "보통",
  hard: "어려움",
};

/** 목록/상세 화면이 받는 공개 사건 요약. STEP 04에서 Zod 스키마로 대체한다. */
export type PublicCaseSummary = {
  id: string;
  title: string;
  intro: string;
  genre: Genre;
  difficulty: Difficulty;
  estimatedMinutes: number;
};
