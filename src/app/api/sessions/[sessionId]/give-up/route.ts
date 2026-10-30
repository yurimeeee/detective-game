import { verifyRequestAuth } from "@/server/auth/verify-request";
import { readJsonBody, withApi } from "@/server/http/route";
import { giveUpSession } from "@/server/repos/attempts-repo";
import { enforceRateLimit } from "@/server/repos/rate-limit-repo";
import { GiveUpBodySchema } from "@/shared/game";

/** 포기. 같은 requestId를 다시 보내면 저장된 결과를 돌려준다. */
export const POST = withApi<RouteContext<"/api/sessions/[sessionId]/give-up">>(
  async (request, { params }) => {
    const auth = await verifyRequestAuth(request);
    await enforceRateLimit(auth.uid, "giveUp");
    const { sessionId } = await params;
    const { requestId } = await readJsonBody(request, GiveUpBodySchema);
    return Response.json(await giveUpSession(sessionId, auth.uid, requestId));
  },
);
