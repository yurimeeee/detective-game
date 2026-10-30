import "server-only";

import { computeScore } from "@/domain/scoring";
import { AiError } from "@/server/ai/ai-error";
import { validateGrade, type AnswerGrader } from "@/server/ai/grader";
import { ApiError } from "@/server/http/api-error";
import { describeError } from "@/server/http/redact";
import { confirmSubmit, reserveSubmit } from "@/server/repos/attempts-repo";
import { getCaseSecret } from "@/server/repos/cases-repo";
import { releaseLease } from "@/server/repos/lease";
import { consumeAiBudget, refundAiBudget } from "@/server/repos/rate-limit-repo";
import type { SubmitAnswerResponse } from "@/shared/game";

const RETRY_MESSAGE =
  "채점을 완료하지 못했습니다. 제출 횟수는 차감되지 않았으니 다시 시도해 주세요.";
const REFUSED_MESSAGE =
  "이 답안은 채점할 수 없습니다. 제출 횟수는 차감되지 않았으니 표현을 바꿔 주세요.";

function toApiError(error: AiError): ApiError {
  return error.failure === "refused"
    ? new ApiError("INVALID_ARGUMENT", REFUSED_MESSAGE, "grader refused")
    : new ApiError("UNAVAILABLE", RETRY_MESSAGE, `grader ${error.failure}: ${error.message}`);
}

/**
 * 최종 추리 제출: 예약(짧은 트랜잭션) → 채점(트랜잭션 밖) → 확정(별도 트랜잭션).
 * 모델은 항목별 충족만 답하고 합산·필수 조건·합격은 서버가 정한다(불변조건 8).
 * 실패하면 예약을 풀고 시도 횟수를 늘리지 않는다. 연결이 끊겨도 결과를 끝까지 저장한다.
 */
export async function submitAnswer(params: {
  sessionId: string;
  uid: string;
  requestId: string;
  answer: string;
  grader: AnswerGrader;
  traceId: string;
}): Promise<SubmitAnswerResponse> {
  const { sessionId, uid, requestId, answer, grader, traceId } = params;

  const reservation = await reserveSubmit(sessionId, uid, requestId, answer);
  if (reservation.kind === "cached") return reservation.response;
  const { session } = reservation;
  const budgetAt = new Date();

  try {
    const secret = await getCaseSecret(session.caseId, session.caseVersion);
    if (!secret) {
      throw new ApiError(
        "UNAVAILABLE",
        undefined,
        `case ${session.caseId} v${session.caseVersion} has no secret`,
      );
    }

    await consumeAiBudget(uid, "grade", budgetAt);
    const startedAt = Date.now();
    const { output, usage } = await grader.grade({
      solution: secret.solution,
      criteria: secret.scoringRubric.map(({ id, description }) => ({ id, description })),
      answer,
    });
    const criteriaResults = validateGrade(output, secret.scoringRubric);
    const outcome = computeScore(secret.scoringRubric, criteriaResults);
    // 비용·호출량 기록. 답안·근거·사건 내용은 남기지 않는다.
    console.info(
      `[ai] grade trace=${traceId} session=${sessionId} model=${grader.model} score=${outcome.score} ` +
        `passed=${outcome.passed} in=${usage.inputTokens} out=${usage.outputTokens} ` +
        `cache_read=${usage.cacheReadTokens} cache_write=${usage.cacheWriteTokens} ` +
        `ms=${Date.now() - startedAt}`,
    );

    return await confirmSubmit(sessionId, uid, requestId, answer, { criteriaResults, outcome });
  } catch (error) {
    await releaseLease(sessionId, requestId).catch((releaseError: unknown) => {
      console.error(`[ai] release failed trace=${traceId}`, describeError(releaseError));
    });
    if (error instanceof AiError) {
      if (error.notBilled) await refundAiBudget(uid, "grade", budgetAt);
      throw toApiError(error);
    }
    throw error;
  }
}
