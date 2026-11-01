import "server-only";

import { AiError } from "@/server/ai/ai-error";
import { resolveClueId, safeStatement, toJudgeCase, type QuestionJudge } from "@/server/ai/judge";
import { ApiError } from "@/server/http/api-error";
import { describeError } from "@/server/http/redact";
import { getCaseSecret, getCaseSummaryForSession } from "@/server/repos/cases-repo";
import { releaseLease } from "@/server/repos/lease";
import { confirmQuestion, reserveQuestion } from "@/server/repos/question-requests-repo";
import { consumeAiBudget, refundAiBudget } from "@/server/repos/rate-limit-repo";
import { listSessionQuestions } from "@/server/repos/sessions-repo";
import { QUESTION_LIMIT, type AskQuestionResponse } from "@/shared/game";

const RETRY_MESSAGE =
  "판정을 완료하지 못했습니다. 질문 횟수는 차감되지 않았으니 다시 시도해 주세요.";
const REFUSED_MESSAGE =
  "이 질문은 판정할 수 없습니다. 질문 횟수는 차감되지 않았으니 표현을 바꿔 주세요.";

function toApiError(error: AiError): ApiError {
  return error.failure === "refused"
    ? new ApiError("INVALID_ARGUMENT", REFUSED_MESSAGE, "judge refused")
    : new ApiError("UNAVAILABLE", RETRY_MESSAGE, `judge ${error.failure}: ${error.message}`);
}

/**
 * 질문 판정: 예약(짧은 트랜잭션) → 판정(트랜잭션 밖) → 확정(별도 트랜잭션).
 * 실패하면 예약을 풀고 횟수를 늘리지 않는다(ADR-006). 풀기마저 실패해도 lease 만료로 복구된다.
 * 클라이언트가 연결을 끊어도 판정을 끝까지 저장한다: 이미 비용을 낸 결과를 재시도가 그대로 받게 하기 위해서다.
 */
export async function askQuestion(params: {
  sessionId: string;
  uid: string;
  requestId: string;
  question: string;
  judge: QuestionJudge;
  traceId: string;
}): Promise<AskQuestionResponse> {
  const { sessionId, uid, requestId, question, judge, traceId } = params;

  const reservation = await reserveQuestion(sessionId, uid, requestId, question);
  if (reservation.kind === "cached") return reservation.response;
  const { session } = reservation;
  const budgetAt = new Date();

  try {
    const [secret, summary, previous] = await Promise.all([
      getCaseSecret(session.caseId, session.caseVersion),
      getCaseSummaryForSession(session.caseId),
      listSessionQuestions(sessionId, { limit: QUESTION_LIMIT }),
    ]);
    if (!secret) {
      throw new ApiError(
        "UNAVAILABLE",
        undefined,
        `case ${session.caseId} v${session.caseVersion} has no secret`,
      );
    }

    await consumeAiBudget(uid, "judge", budgetAt);
    const startedAt = Date.now();
    const { output, usage } = await judge.judge({
      caseData: toJudgeCase(summary.intro, secret),
      history: previous.questions.map((q) => ({ question: q.text, verdict: q.verdict })),
      question,
    });
    // 비용·호출량 기록. 질문 내용과 사건 내용은 남기지 않는다.
    console.info(
      `[ai] judge trace=${traceId} session=${sessionId} model=${judge.model} verdict=${output.verdict} ` +
        `in=${usage.inputTokens} out=${usage.outputTokens} cache_read=${usage.cacheReadTokens} ` +
        `cache_write=${usage.cacheWriteTokens} ms=${Date.now() - startedAt}`,
    );

    return await confirmQuestion(sessionId, uid, requestId, question, {
      verdict: output.verdict,
      clueId: resolveClueId(output, secret.keyClues),
      statement: safeStatement(question, output.statement),
    });
  } catch (error) {
    await releaseLease(sessionId, requestId).catch((releaseError: unknown) => {
      console.error(`[ai] release failed trace=${traceId}`, describeError(releaseError));
    });
    if (error instanceof AiError) {
      if (error.notBilled) await refundAiBudget(uid, "judge", budgetAt);
      throw toApiError(error);
    }
    throw error;
  }
}
