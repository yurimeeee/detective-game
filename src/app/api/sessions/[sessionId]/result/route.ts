import { verifyRequestAuth } from "@/server/auth/verify-request";
import { withApi } from "@/server/http/route";
import { getSessionResult } from "@/server/repos/result-repo";
import { getOwnedSession } from "@/server/repos/sessions-repo";

/** 종료된 세션의 결과·진상. 진행 중이면 403. */
export const GET = withApi<RouteContext<"/api/sessions/[sessionId]/result">>(
  async (request, { params }) => {
    const auth = await verifyRequestAuth(request);
    const { sessionId } = await params;
    return Response.json(await getSessionResult(await getOwnedSession(sessionId, auth.uid)));
  },
);
