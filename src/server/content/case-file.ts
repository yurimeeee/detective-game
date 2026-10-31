import "server-only";

import { z } from "zod";

import { CaseDocSchema, CaseSecretSchema, type CaseDoc, type CaseSecret } from "@/server/schemas/case-docs";
import { VerdictSchema } from "@/shared/game";
import { CaseIdSchema } from "@/shared/ids";

/**
 * `content/cases/{id}.json` — 사건 원본 파일(공개 + 비공개 필드). 시드가 cases / caseSecrets로 분리 저장한다.
 * published는 파일에 두지 않는다: validation.status === APPROVED인 파일만 시드가 공개한다.
 */
export const CaseFileSchema = z.object({
  id: CaseIdSchema,
  title: z.string().min(1).max(100),
  intro: z.string().min(1).max(2000),
  genre: CaseDocSchema.shape.genre,
  difficulty: CaseDocSchema.shape.difficulty,
  estimatedMinutes: CaseDocSchema.shape.estimatedMinutes,
  thumbnailUrl: CaseDocSchema.shape.thumbnailUrl,
  sortOrder: z.number().int(),
  contentVersion: z.number().int().min(1),
  solution: z.string().min(1),
  facts: z.array(z.object({ id: z.string(), statement: z.string() })),
  characters: z.array(z.object({ name: z.string(), description: z.string() })),
  timeline: z.array(z.object({ time: z.string(), event: z.string() })),
  keyClues: z.array(z.object({ id: z.string(), description: z.string() })),
  hints: z.array(z.string()),
  qaExamples: z.array(
    z.object({
      question: z.string().min(1),
      verdict: VerdictSchema,
      rationale: z.string().min(1),
      clueId: z.string().optional(),
    }),
  ),
  scoringRubric: z.array(
    z.object({ id: z.string(), description: z.string(), points: z.number(), required: z.boolean() }),
  ),
  validation: z.object({
    status: z.enum(["DRAFT", "REVISE", "APPROVED", "REJECTED"]),
    issues: z.array(z.string()),
    reviewedAt: z.iso.datetime().optional(),
    reviewedBy: z.string().min(1).optional(),
  }),
});
export type CaseFile = z.infer<typeof CaseFileSchema>;

/**
 * `content/regression/{id}.json` — 동의어·부정형 회귀 데이터.
 * group 안에서 polarity "same"은 기준(base)과 같은 판정, "negated"는 YES↔NO가 뒤집힌 판정이어야 한다.
 */
export const RegressionItemSchema = z.object({
  group: z.string().min(1),
  polarity: z.enum(["base", "same", "negated"]),
  question: z.string().min(1),
  expected: VerdictSchema,
  factIds: z.array(z.string()).min(1),
});
export const RegressionFileSchema = z.object({
  caseId: CaseIdSchema,
  items: z.array(RegressionItemSchema),
});
export type RegressionFile = z.infer<typeof RegressionFileSchema>;

/** 파일 → 저장 문서. CaseSecretSchema 검증(힌트 3·루브릭 100 등)을 통과해야 한다. */
export function toStoredDocuments(file: CaseFile): { caseDoc: CaseDoc; secret: CaseSecret } {
  const caseDoc = CaseDocSchema.parse({
    title: file.title,
    intro: file.intro,
    genre: file.genre,
    difficulty: file.difficulty,
    estimatedMinutes: file.estimatedMinutes,
    keywordCount: file.scoringRubric.filter((c) => c.required).length,
    ...(file.thumbnailUrl ? { thumbnailUrl: file.thumbnailUrl } : {}),
    published: false,
    sortOrder: file.sortOrder,
    contentVersion: file.contentVersion,
  });
  const secret = CaseSecretSchema.parse({
    caseId: file.id,
    contentVersion: file.contentVersion,
    solution: file.solution,
    facts: file.facts,
    characters: file.characters,
    timeline: file.timeline,
    keyClues: file.keyClues,
    hints: file.hints,
    qaExamples: file.qaExamples,
    scoringRubric: file.scoringRubric,
    validation: {
      status: file.validation.status,
      issues: file.validation.issues,
      ...(file.validation.reviewedAt ? { reviewedAt: new Date(file.validation.reviewedAt) } : {}),
      ...(file.validation.reviewedBy ? { reviewedBy: file.validation.reviewedBy } : {}),
    },
  });
  return { caseDoc, secret };
}
