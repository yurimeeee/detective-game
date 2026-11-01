import { z } from "zod";

import { PublicCaseSummarySchema } from "@/shared/case";
import { CaseIdSchema, DocIdSchema, RequestIdSchema } from "@/shared/ids";

/** 질문 판정 결과. 서버가 확정한 값만 클라이언트에 전달된다. */
export const VERDICTS = ["YES", "NO", "IRRELEVANT", "CLARIFY", "UNKNOWN"] as const;
export const VerdictSchema = z.enum(VERDICTS);
export type Verdict = z.infer<typeof VerdictSchema>;

export const VERDICT_LABELS: Record<Verdict, string> = {
  YES: "예",
  NO: "아니오",
  IRRELEVANT: "관계없음",
  CLARIFY: "다시 질문",
  UNKNOWN: "알 수 없음",
};

export const QUESTION_MAX_LENGTH = 200;
export const QUESTION_LIMIT = 35;
/** 권장 질문 수. 화면에 목표로만 보여 주며 제한이나 점수에는 쓰지 않는다. */
export const TARGET_QUESTIONS = 15;
/** 질문을 이만큼 할 때마다 다음 힌트가 무료로 열린다(ADR-025). */
export const HINT_EVERY = 10;
/** 자동 공개 전에 힌트를 직접 열 때 최종 점수에서 깎는 점수(ADR-025). */
export const EARLY_HINT_COST = 10;
export const HINT_LEVELS = 3;
export const SUBMIT_ATTEMPT_LIMIT = 3;
export const ANSWER_MAX_LENGTH = 2000;
export const NOTE_MAX_LENGTH = 5000;
export const PASS_SCORE = 80;
/** 마지막 활동 후 이 기간이 지나면 EXPIRED(ADR-004). */
export const SESSION_EXPIRY_MS = 7 * 24 * 60 * 60 * 1000;

/** 질문 수만으로 열리는 힌트 단계. */
export function hintsUnlockedBy(questionCount: number): number {
  return Math.min(HINT_LEVELS, Math.floor(questionCount / HINT_EVERY));
}

/** 추리 점수에서 힌트 감점을 뺀 최종 점수. 정답 판정에는 쓰지 않는다(ADR-025). */
export function finalScore(score: number, earlyHintCount: number): number {
  return Math.max(0, score - earlyHintCount * EARLY_HINT_COST);
}

/** ADR-004 세션 상태. IN_PROGRESS 외에는 모두 종료 상태이며 진상 공개 대상이다. */
export const SESSION_STATUSES = ["IN_PROGRESS", "SOLVED", "FAILED", "GAVE_UP", "EXPIRED"] as const;
export const SessionStatusSchema = z.enum(SESSION_STATUSES);
export type SessionStatus = z.infer<typeof SessionStatusSchema>;
export type TerminalStatus = Exclude<SessionStatus, "IN_PROGRESS">;

export function isTerminalStatus(status: SessionStatus): status is TerminalStatus {
  return status !== "IN_PROGRESS";
}

export const SESSION_STATUS_LABELS: Record<SessionStatus, string> = {
  IN_PROGRESS: "진행 중",
  SOLVED: "해결",
  FAILED: "제출 기회 소진",
  GAVE_UP: "포기",
  EXPIRED: "기간 만료",
};

/** 사용자 입력: 질문. 앞뒤 공백 제거 후 1~200자. */
export const QuestionTextSchema = z.string().trim().min(1).max(QUESTION_MAX_LENGTH);
/** 사용자 입력: 최종 추리. */
export const AnswerTextSchema = z.string().trim().min(1).max(ANSWER_MAX_LENGTH);
/** 사용자 입력: 노트(빈 문자열 허용). */
export const NoteBodySchema = z.string().max(NOTE_MAX_LENGTH);

/** 클라이언트에 보내는 세션 상태. userId·inFlight·채점 근거 등 내부 필드는 포함하지 않는다. */
export const PublicSessionSchema = z.object({
  id: DocIdSchema,
  caseId: CaseIdSchema,
  status: SessionStatusSchema,
  questionCount: z.number().int().min(0).max(QUESTION_LIMIT),
  hintLevel: z.number().int().min(0).max(HINT_LEVELS),
  earlyHintCount: z.number().int().min(0).max(HINT_LEVELS),
  attemptCount: z.number().int().min(0).max(SUBMIT_ATTEMPT_LIMIT),
  startedAt: z.iso.datetime(),
  lastActivityAt: z.iso.datetime(),
  completedAt: z.iso.datetime().optional(),
});
export type PublicSession = z.infer<typeof PublicSessionSchema>;

/** 클라이언트에 보내는 질문 기록. clueId는 내보내지 않는다(ADR-007). */
export const PublicQuestionSchema = z.object({
  id: DocIdSchema,
  text: z.string(),
  verdict: VerdictSchema,
  message: z.string(),
  isKeyClue: z.boolean(),
  createdAt: z.iso.datetime(),
});
export type PublicQuestion = z.infer<typeof PublicQuestionSchema>;

/**
 * 판정별 공개 문구. 모델이 쓴 문장은 내보내지 않으므로 응답으로 비밀이 새는 경로가 없다(ADR-020).
 * YES/NO는 질문 명제의 참·거짓이므로(ADR-017) 부정 의문문에도 뜻이 분명하도록 명제 기준으로 말한다.
 */
export const VERDICT_MESSAGES: Record<Verdict, string> = {
  YES: "네, 질문하신 내용은 사실입니다.",
  NO: "아니요, 질문하신 내용은 사실이 아닙니다.",
  IRRELEVANT: "이 사건과는 관계없는 내용입니다.",
  CLARIFY: "질문이 모호합니다. 대상이나 시점을 구체적으로 정해 다시 질문해 주세요.",
  UNKNOWN: "확정된 사실만으로는 알 수 없습니다.",
};

/**
 * 공개 답변 문구. YES/NO는 판정한 명제를 함께 보여 줘 "아니요"가 어느 쪽을 부정하는지 분명히 한다(ADR-029).
 * statement는 서버가 안전성을 확인한 문장만 넘긴다. 없으면 고정 문구를 쓴다.
 */
export function verdictMessage(verdict: Verdict, statement?: string): string {
  if (!statement || (verdict !== "YES" && verdict !== "NO")) return VERDICT_MESSAGES[verdict];
  return `${verdict === "YES" ? "네, 사실입니다" : "아니요, 사실이 아닙니다"}: ${statement}.`;
}

/** 질문 기록 페이지 크기. 세션당 질문은 최대 QUESTION_LIMIT개. */
export const QUESTION_PAGE_SIZE = 20;

export const AskQuestionBodySchema = z.object({
  question: QuestionTextSchema,
  requestId: RequestIdSchema,
});
export type AskQuestionBody = z.infer<typeof AskQuestionBodySchema>;

export const AskQuestionResponseSchema = z.object({
  verdict: VerdictSchema,
  message: z.string(),
  isKeyClue: z.boolean(),
  questionCount: z.number().int().min(0).max(QUESTION_LIMIT),
  /** 이 질문으로 힌트가 자동 공개되면 올라간 단계. 원문은 GET /hints로 받는다. */
  hintLevel: z.number().int().min(0).max(HINT_LEVELS),
  /** 화면 기록에 그대로 붙일 수 있는 저장된 질문 */
  question: PublicQuestionSchema,
});
export type AskQuestionResponse = z.infer<typeof AskQuestionResponseSchema>;

export const RevealHintBodySchema = z.object({
  requestId: RequestIdSchema,
  /** 공개하려는 단계. 서버의 현재 단계 + 1이어야 한다(건너뛰기·여러 탭 중복 공개 차단). */
  level: z.number().int().min(1).max(HINT_LEVELS),
});
export type RevealHintBody = z.infer<typeof RevealHintBodySchema>;

export const RevealHintResponseSchema = z.object({
  hintLevel: z.number().int().min(1).max(HINT_LEVELS),
  hintText: z.string(),
});
export type RevealHintResponse = z.infer<typeof RevealHintResponseSchema>;

export const PublicHintSchema = z.object({
  level: z.number().int().min(1).max(HINT_LEVELS),
  text: z.string(),
});
export type PublicHint = z.infer<typeof PublicHintSchema>;

/** 이미 공개된 힌트만 담는다. 아직 공개하지 않은 단계는 응답에 없다. */
export const HintListResponseSchema = z.object({ hints: z.array(PublicHintSchema) });

export const SaveNoteBodySchema = z.object({ body: NoteBodySchema });
export const NoteResponseSchema = z.object({
  body: NoteBodySchema,
  updatedAt: z.iso.datetime().nullable(),
});
export const SaveNoteResponseSchema = z.object({ updatedAt: z.iso.datetime() });

export const SubmitAnswerBodySchema = z.object({
  answer: AnswerTextSchema,
  requestId: RequestIdSchema,
});

/** 채점 근거·기준 설명은 포함하지 않는다(진행 중 진상 유출 방지). 항목별 내역은 결과 조회로만 나간다. */
export const SubmitAnswerResponseSchema = z.object({
  /** 이번 제출의 점수 */
  score: z.number().int().min(0).max(100),
  isCorrect: z.boolean(),
  feedback: z.string(),
  attemptsRemaining: z.number().int().min(0).max(SUBMIT_ATTEMPT_LIMIT),
  status: SessionStatusSchema,
});
export type SubmitAnswerResponse = z.infer<typeof SubmitAnswerResponseSchema>;

export const GiveUpBodySchema = z.object({ requestId: RequestIdSchema });
export const GiveUpResponseSchema = z.object({ session: PublicSessionSchema });
export type GiveUpResponse = z.infer<typeof GiveUpResponseSchema>;

/** 종료된 세션의 결과. 진상·루브릭 설명·채점 근거는 여기서만 내보낸다. */
export const SessionResultSchema = z.object({
  session: PublicSessionSchema,
  case: PublicCaseSummarySchema,
  /** 시도별 최고점. 제출하지 않았으면 null. */
  score: z.number().int().min(0).max(100).nullable(),
  isCorrect: z.boolean(),
  solution: z.string(),
  attempts: z.array(
    z.object({
      id: DocIdSchema,
      answer: z.string(),
      score: z.number().int().min(0).max(100),
      passed: z.boolean(),
      createdAt: z.iso.datetime(),
      criteria: z.array(
        z.object({
          description: z.string(),
          points: z.number().int(),
          required: z.boolean(),
          met: z.boolean(),
          rationale: z.string(),
        }),
      ),
    }),
  ),
});
export type SessionResult = z.infer<typeof SessionResultSchema>;

export const StartSessionBodySchema = z.object({
  caseId: CaseIdSchema,
  requestId: RequestIdSchema,
});
export type StartSessionBody = z.infer<typeof StartSessionBodySchema>;

export const StartSessionResponseSchema = z.object({
  session: PublicSessionSchema,
  /** 같은 사건의 진행 중 세션을 돌려준 경우 true */
  resumed: z.boolean(),
});

export const QuestionPageSchema = z.object({
  /** 오래된 것 → 최신 순 */
  questions: z.array(PublicQuestionSchema),
  /** 더 오래된 질문을 가져올 커서. 없으면 처음까지 모두 받은 것. */
  nextCursor: DocIdSchema.optional(),
});
export type QuestionPage = z.infer<typeof QuestionPageSchema>;

export const SessionViewSchema = QuestionPageSchema.extend({
  session: PublicSessionSchema,
  case: PublicCaseSummarySchema,
});
export type SessionView = z.infer<typeof SessionViewSchema>;

export const ActiveSessionResponseSchema = z.object({ session: PublicSessionSchema.nullable() });
/** 내 기록 한 줄. 점수는 이미 플레이어에게 알려 준 값(시도별 최고점)만 담는다. */
export const SessionRecordSchema = PublicSessionSchema.extend({
  caseTitle: z.string(),
  score: z.number().int().min(0).max(100).nullable(),
});
export type SessionRecord = z.infer<typeof SessionRecordSchema>;
export const SessionListResponseSchema = z.object({ sessions: z.array(SessionRecordSchema) });

export const FEEDBACK_MAX_LENGTH = 1000;
export const FEEDBACK_CATEGORIES = ["JUDGMENT", "GRADING", "CONTENT", "BUG", "OTHER"] as const;
export const FeedbackCategorySchema = z.enum(FEEDBACK_CATEGORIES);
export type FeedbackCategory = z.infer<typeof FeedbackCategorySchema>;
export const FEEDBACK_CATEGORY_LABELS: Record<FeedbackCategory, string> = {
  JUDGMENT: "판정이 이상해요",
  GRADING: "채점이 이상해요",
  CONTENT: "사건 내용",
  BUG: "화면·오류",
  OTHER: "기타",
};
export const FeedbackMessageSchema = z.string().trim().min(1).max(FEEDBACK_MAX_LENGTH);
export const SubmitFeedbackBodySchema = z.object({
  requestId: RequestIdSchema,
  category: FeedbackCategorySchema,
  message: FeedbackMessageSchema,
});
export type SubmitFeedbackBody = z.infer<typeof SubmitFeedbackBodySchema>;
export const SubmitFeedbackResponseSchema = z.object({ ok: z.literal(true) });
