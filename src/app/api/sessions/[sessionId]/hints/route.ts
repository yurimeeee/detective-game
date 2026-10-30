import { verifyRequestAuth } from "@/server/auth/verify-request";
import { readJsonBody, withApi } from "@/server/http/route";
import { getRevealedHints, revealHint } from "@/server/repos/hints-repo";
import { enforceRateLimit } from "@/server/repos/rate-limit-repo";
import { getOwnedSession } from "@/server/repos/sessions-repo";
import { RevealHintBodySchema } from "@/shared/game";

/** 이미 공개한 힌트(새로고침 복구용). 아직 공개하지 않은 단계는 포함하지 않는다. */
export const GET = withApi<RouteContext<"/api/sessions/[sessionId]/hints">>(
  async (request, { params }) => {
    const auth = await verifyRequestAuth(request);
    const { sessionId } = await params;
    const session = await getOwnedSession(sessionId, auth.uid);
    return Response.json({ hints: await getRevealedHints(session) });
  },
);

/** 다음 단계 힌트 공개. 같은 requestId를 다시 보내면 저장된 결과를 돌려준다. */
export const POST = withApi<RouteContext<"/api/sessions/[sessionId]/hints">>(
  async (request, { params }) => {
    const auth = await verifyRequestAuth(request);
    await enforceRateLimit(auth.uid, "hint");
    const { sessionId } = await params;
    const { requestId, level } = await readJsonBody(request, RevealHintBodySchema);
    return Response.json(await revealHint(sessionId, auth.uid, requestId, level));
  },
);
