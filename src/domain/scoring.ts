import { PASS_SCORE, type SessionStatus } from "@/shared/game";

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

/**
 * 플레이어에게 보여 줄 피드백. 고정 문구만 쓴다: 채점 모델은 진상을 알고 있으므로
 * 그 문장을 진행 중에 내보내면 진상이 샐 수 있다(불변조건 6).
 */
export function attemptFeedback({
  passed,
  missingRequired,
  status,
}: {
  passed: boolean;
  missingRequired: string[];
  status: SessionStatus;
}): string {
  if (passed) return "정답입니다. 사건의 핵심을 모두 짚었습니다.";
  if (status === "FAILED") return "제출 기회를 모두 사용했습니다. 결과에서 진상을 확인해 보세요.";
  return missingRequired.length > 0
    ? "아직 사건의 핵심 요소가 빠져 있습니다. 더 조사한 뒤 다시 제출해 보세요."
    : "핵심은 짚었지만 설명이 충분하지 않습니다. 원인과 경위를 더 구체적으로 적어 보세요.";
}
