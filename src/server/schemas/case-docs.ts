import "server-only";

import { z } from "zod";

import { PublicCaseSummarySchema } from "@/shared/case";
import { VerdictSchema } from "@/shared/game";

/** `cases/{caseId}` — 공개 메타데이터 + 서버 관리 필드. id는 저장하지 않고 문서 ID에서 채운다. */
export const CaseDocSchema = PublicCaseSummarySchema.omit({ id: true }).extend({
  published: z.boolean(),
  sortOrder: z.number().int(),
  contentVersion: z.number().int().min(1),
});
export type CaseDoc = z.infer<typeof CaseDocSchema>;

/** 콘텐츠 검수 상태. APPROVED만 공개 가능(사람 승인). */
export const CONTENT_STATUSES = ["DRAFT", "REVISE", "APPROVED", "REJECTED"] as const;
export const ContentStatusSchema = z.enum(CONTENT_STATUSES);
export type ContentStatus = z.infer<typeof ContentStatusSchema>;

const FactIdSchema = z.string().regex(/^F\d{1,3}$/);
const CriterionIdSchema = z.string().regex(/^R\d{1,3}$/);

export const FactSchema = z.object({ id: FactIdSchema, statement: z.string().min(1) });

export const QaExampleSchema = z.object({
  question: z.string().min(1),
  verdict: VerdictSchema,
  rationale: z.string().min(1),
  clueId: z.string().min(1).optional(),
});

export const RubricCriterionSchema = z.object({
  id: CriterionIdSchema,
  description: z.string().min(1),
  points: z.number().int().min(1).max(100),
  required: z.boolean(),
});
export type RubricCriterion = z.infer<typeof RubricCriterionSchema>;

/**
 * `caseSecrets/{caseId}/versions/{contentVersion}` — 서버 전용(ADR-007).
 * 저장 구조 검증만 한다. 25+ 질문·논리 검사 등 공개 승인 게이트는 STEP 05 validate-case가 담당.
 */
export const CaseSecretSchema = z
  .object({
    caseId: z.string().min(1),
    contentVersion: z.number().int().min(1),
    solution: z.string().min(1),
    facts: z.array(FactSchema).min(1),
    characters: z.array(z.object({ name: z.string().min(1), description: z.string() })),
    timeline: z.array(z.object({ time: z.string().min(1), event: z.string().min(1) })),
    keyClues: z.array(z.object({ id: z.string().min(1), description: z.string().min(1) })),
    hints: z.tuple([z.string().min(1), z.string().min(1), z.string().min(1)]),
    qaExamples: z.array(QaExampleSchema),
    scoringRubric: z.array(RubricCriterionSchema).min(1),
    validation: z.object({
      status: ContentStatusSchema,
      issues: z.array(z.string()),
      reviewedAt: z.date().optional(),
      reviewedBy: z.string().optional(),
    }),
  })
  .superRefine((secret, ctx) => {
    const total = secret.scoringRubric.reduce((sum, c) => sum + c.points, 0);
    if (total !== 100) {
      ctx.addIssue({
        code: "custom",
        path: ["scoringRubric"],
        message: `rubric points must sum to 100 (got ${total})`,
      });
    }
    if (!secret.scoringRubric.some((c) => c.required)) {
      ctx.addIssue({
        code: "custom",
        path: ["scoringRubric"],
        message: "at least one required criterion",
      });
    }
    const unique = (ids: string[]) => new Set(ids).size === ids.length;
    if (!unique(secret.facts.map((f) => f.id))) {
      ctx.addIssue({ code: "custom", path: ["facts"], message: "duplicate fact id" });
    }
    if (!unique(secret.scoringRubric.map((c) => c.id))) {
      ctx.addIssue({ code: "custom", path: ["scoringRubric"], message: "duplicate criterion id" });
    }
    const clueIds = new Set(secret.keyClues.map((c) => c.id));
    secret.qaExamples.forEach((qa, i) => {
      if (qa.clueId && !clueIds.has(qa.clueId)) {
        ctx.addIssue({
          code: "custom",
          path: ["qaExamples", i, "clueId"],
          message: "unknown clue id",
        });
      }
    });
  });
export type CaseSecret = z.infer<typeof CaseSecretSchema>;
