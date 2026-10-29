/**
 * 사건 콘텐츠 검수 상태 전이. 사람 승인으로만 APPROVED가 되며, APPROVED만 공개할 수 있다.
 * DRAFT → REVISE(수정 요청) → DRAFT(수정 후 재검수) …, DRAFT → APPROVED | REJECTED,
 * APPROVED → REVISE(공개 후 결함 발견 시 회수). REJECTED는 종료.
 */
export type ContentStatus = "DRAFT" | "REVISE" | "APPROVED" | "REJECTED";

const ALLOWED: Record<ContentStatus, readonly ContentStatus[]> = {
  DRAFT: ["REVISE", "APPROVED", "REJECTED"],
  REVISE: ["DRAFT"],
  APPROVED: ["REVISE"],
  REJECTED: [],
};

export function canTransitionContent(from: ContentStatus, to: ContentStatus): boolean {
  return ALLOWED[from].includes(to);
}

export function isPublishable(status: ContentStatus): boolean {
  return status === "APPROVED";
}
