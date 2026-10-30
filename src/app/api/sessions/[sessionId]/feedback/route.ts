import { verifyRequestAuth } from "@/server/auth/verify-request";
import { readJsonBody, withApi } from "@/server/http/route";
import { saveFeedback } from "@/server/repos/feedback-repo";
import { enforceRateLimit } from "@/server/repos/rate-limit-repo";
import { getOwnedSession } from "@/server/repos/sessions-repo";
import { SubmitFeedbackBodySchema } from "@/shared/game";

/** 베타 피드백. 세션 상태와 관계없이 보낼 수 있고, 같은 requestId를 다시 보내도 하나만 저장된다. */
export const POST = withApi<RouteContext<"/api/sessions/[sessionId]/feedback">>(
  async (request, { params }) => {
    const auth = await verifyRequestAuth(request);
    await enforceRateLimit(auth.uid, "feedback");
    const { sessionId } = await params;
    const body = await readJsonBody(request, SubmitFeedbackBodySchema);
    const session = await getOwnedSession(sessionId, auth.uid);
    await saveFeedback(session, auth.uid, body);
    return Response.json({ ok: true }, { status: 201 });
  },
);
