import { PASS_SCORE } from "@/shared/game";

type Criterion = { id: string; points: number; required: boolean };
type CriterionResult = { criterionId: string; met: boolean };

export type ScoreOutcome = {
  score: number;
  passed: boolean;
  missingRequired: string[];
};

/**
 * 서버가 루브릭으로 점수를 확정한다(불변조건 8). AI는 항목별 met만 제시한다.
 * 루브릭에 없는 항목 결과는 무시하고, 결과가 없는 항목은 미충족으로 본다.
 */
export function computeScore(rubric: Criterion[], results: CriterionResult[]): ScoreOutcome {
  const met = new Set(results.filter((r) => r.met).map((r) => r.criterionId));
  const score = rubric.reduce((sum, c) => sum + (met.has(c.id) ? c.points : 0), 0);
  const missingRequired = rubric.filter((c) => c.required && !met.has(c.id)).map((c) => c.id);
  return { score, passed: score >= PASS_SCORE && missingRequired.length === 0, missingRequired };
}
