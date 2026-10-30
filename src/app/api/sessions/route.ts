import { verifyRequestAuth } from "@/server/auth/verify-request";
import { readJsonBody, withApi } from "@/server/http/route";
import { enforceRateLimit } from "@/server/repos/rate-limit-repo";
import { startOrResumeSession, toPublicSession } from "@/server/repos/sessions-repo";
import { StartSessionBodySchema } from "@/shared/game";

/**
 * 사건 시작. 같은 사건의 진행 중 세션이 있으면 새로 만들지 않고 돌려준다(200, resumed=true).
 * 중복 요청은 사용자+사건 포인터로 하나의 세션에 수렴하므로 requestId는 추적용으로만 받는다(ADR-019).
 */
export const POST = withApi(async (request) => {
  const auth = await verifyRequestAuth(request);
  await enforceRateLimit(auth.uid, "session");
  const body = await readJsonBody(request, StartSessionBodySchema);
  const { session, resumed } = await startOrResumeSession(auth.uid, body.caseId);
  return Response.json(
    { session: toPublicSession(session), resumed },
    { status: resumed ? 200 : 201 },
  );
});
