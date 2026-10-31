import "server-only";

import { z } from "zod";

import { CaseIdSchema, DocIdSchema, RequestIdSchema } from "@/shared/ids";
import {
  AnswerTextSchema,
  FeedbackCategorySchema,
  FeedbackMessageSchema,
  HINT_LEVELS,
  NoteBodySchema,
  QUESTION_LIMIT,
  QuestionTextSchema,
  SessionStatusSchema,
  SUBMIT_ATTEMPT_LIMIT,
  VerdictSchema,
} from "@/shared/game";

export const UserDocSchema = z.object({
  createdAt: z.date(),
  lastPlayedAt: z.date(),
  displayName: z.string().max(40).optional(),
});
export type UserDoc = z.infer<typeof UserDocSchema>;

/**
 * `users/{uid}/activeSessions/{caseId}` — 사용자+사건당 진행 세션 포인터(ADR-019).
 * 시작 트랜잭션이 이 문서를 읽고 쓰므로 동시 시작이 직렬화된다. 가리키는 세션이 종료되면 다음 시작 때 교체된다.
 */
export const ActiveSessionPointerSchema = z.object({
  sessionId: DocIdSchema,
  createdAt: z.date(),
});
export type ActiveSessionPointer = z.infer<typeof ActiveSessionPointerSchema>;

export const IN_FLIGHT_KINDS = ["question", "submit"] as const;

/** AI 호출 예약(lease). 만료되면 다른 요청이 회수할 수 있다(ADR, 불변조건 5). */
export const InFlightSchema = z.object({
  requestId: RequestIdSchema,
  kind: z.enum(IN_FLIGHT_KINDS),
  expiresAt: z.date(),
});
export type InFlight = z.infer<typeof InFlightSchema>;

/** `gameSessions/{sessionId}` */
export const GameSessionDocSchema = z.object({
  userId: z.string().min(1),
  caseId: CaseIdSchema,
  caseVersion: z.number().int().min(1),
  status: SessionStatusSchema,
  questionCount: z.number().int().min(0).max(QUESTION_LIMIT),
  hintLevel: z.number().int().min(0).max(HINT_LEVELS),
  /** 자동 공개 전에 직접 연 힌트 수(ADR-025). */
  earlyHintCount: z.number().int().min(0).max(HINT_LEVELS).default(0),
  attemptCount: z.number().int().min(0).max(SUBMIT_ATTEMPT_LIMIT),
  score: z.number().int().min(0).max(100).optional(),
  startedAt: z.date(),
  lastActivityAt: z.date(),
  completedAt: z.date().optional(),
  inFlight: InFlightSchema.optional(),
  /** 낙관적 동시성 제어용. 모든 서버 쓰기에서 1 증가. */
  version: z.number().int().min(0),
});
export type GameSessionDoc = z.infer<typeof GameSessionDocSchema>;

/** `gameSessions/{id}/questions/{qid}` */
export const QuestionDocSchema = z.object({
  requestId: RequestIdSchema,
  text: QuestionTextSchema,
  verdict: VerdictSchema,
  message: z.string().min(1).max(500),
  clueId: z.string().optional(),
  createdAt: z.date(),
});
export type QuestionDoc = z.infer<typeof QuestionDocSchema>;

export const CriterionResultSchema = z.object({
  criterionId: z.string().min(1),
  met: z.boolean(),
  rationale: z.string().max(500),
});
export type CriterionResult = z.infer<typeof CriterionResultSchema>;

/** `gameSessions/{id}/attempts/{aid}` */
export const AttemptDocSchema = z.object({
  requestId: RequestIdSchema,
  answer: AnswerTextSchema,
  criteriaResults: z.array(CriterionResultSchema),
  score: z.number().int().min(0).max(100),
  passed: z.boolean(),
  feedback: z.string().max(1000),
  createdAt: z.date(),
});
export type AttemptDoc = z.infer<typeof AttemptDocSchema>;

/** `gameSessions/{id}/notes/main` */
export const NoteDocSchema = z.object({ body: NoteBodySchema, updatedAt: z.date() });
export type NoteDoc = z.infer<typeof NoteDocSchema>;

/** feedback/{sessionId}_{requestId}. 플레이어가 쓴 글이며 서버 전용이다. */
export const FeedbackDocSchema = z.object({
  userId: z.string().min(1),
  sessionId: z.string().min(1),
  caseId: z.string().min(1),
  caseVersion: z.number().int().min(1),
  category: FeedbackCategorySchema,
  message: FeedbackMessageSchema,
  createdAt: z.date(),
});

/** rateLimits/{key}_{window}. expiresAt은 TTL 정책 대상이다. */
export const RateLimitDocSchema = z.object({ count: z.number().int().min(0), expiresAt: z.date() });

export const REQUEST_KINDS = ["start", "question", "hint", "submit", "give-up"] as const;

/** `gameSessions/{id}/requests/{requestId}` — 멱등성 캐시. response는 공개 가능한 응답 본문만 저장. */
export const RequestDocSchema = z.object({
  kind: z.enum(REQUEST_KINDS),
  status: z.enum(["PENDING", "DONE", "FAILED"]),
  /** 요청 내용 지문. 같은 requestId로 다른 내용을 보내면 거부한다. */
  fingerprint: z.string().optional(),
  response: z.record(z.string(), z.unknown()).optional(),
  createdAt: z.date(),
  updatedAt: z.date(),
});
export type RequestDoc = z.infer<typeof RequestDocSchema>;
