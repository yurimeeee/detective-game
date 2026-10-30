import { getAnswerGrader } from "@/server/ai/get-grader";
import { verifyRequestAuth } from "@/server/auth/verify-request";
import { submitAnswer } from "@/server/game/submit-answer";
import { readJsonBody, withApi } from "@/server/http/route";
import { enforceRateLimit } from "@/server/repos/rate-limit-repo";
import { SubmitAnswerBodySchema } from "@/shared/game";

/** 최종 추리 제출. 같은 requestId를 다시 보내면 저장된 결과를 돌려준다(재채점·재차감 없음). */
export const POST = withApi<RouteContext<"/api/sessions/[sessionId]/submit">>(
  async (request, { params }, traceId) => {
    const auth = await verifyRequestAuth(request);
    await enforceRateLimit(auth.uid, "submit");
    const { sessionId } = await params;
    const { answer, requestId } = await readJsonBody(request, SubmitAnswerBodySchema);
    const grader = getAnswerGrader();
    return Response.json(
      await submitAnswer({ sessionId, uid: auth.uid, requestId, answer, grader, traceId }),
    );
  },
);
