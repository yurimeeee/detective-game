import "server-only";

import { z } from "zod";

import { AiError, type AiUsage } from "@/server/ai/ai-error";
import type { RubricCriterion } from "@/server/schemas/case-docs";
import type { CriterionResult } from "@/server/schemas/session-docs";

const RATIONALE_MAX_LENGTH = 500;

/** 채점기 입력. 배점·필수 여부는 넘기지 않는다: 모델은 항목 충족만 판단하고 합산은 서버가 한다(불변조건 8). */
export type GradeInput = {
  solution: string;
  criteria: Pick<RubricCriterion, "id" | "description">[];
  answer: string;
};

export const GraderOutputSchema = z.object({
  criteria: z.array(
    z.object({
      criterionId: z.string(),
      met: z.boolean(),
      rationale: z.string(),
    }),
  ),
});
export type GraderOutput = z.infer<typeof GraderOutputSchema>;

export type GradeResponse = { output: GraderOutput; usage: AiUsage };

export interface AnswerGrader {
  readonly model: string;
  grade(input: GradeInput): Promise<GradeResponse>;
}

/**
 * 모델 출력을 루브릭과 대조한다. 항목이 빠지거나 모르는 항목·중복이 있으면 잘못된 출력이다:
 * 빠진 항목을 미충족으로 처리하면 플레이어가 모델 오류 때문에 제출 기회를 잃는다.
 */
export function validateGrade(
  output: GraderOutput,
  criteria: Pick<RubricCriterion, "id">[],
): CriterionResult[] {
  const expected = new Set(criteria.map((c) => c.id));
  const seen = new Set<string>();
  for (const result of output.criteria) {
    if (!expected.has(result.criterionId) || seen.has(result.criterionId)) {
      throw new AiError("invalid-output", "unknown or duplicate criterion");
    }
    seen.add(result.criterionId);
  }
  if (seen.size !== expected.size) throw new AiError("invalid-output", "missing criterion");
  return output.criteria.map((r) => ({
    criterionId: r.criterionId,
    met: r.met,
    rationale: r.rationale.slice(0, RATIONALE_MAX_LENGTH),
  }));
}
