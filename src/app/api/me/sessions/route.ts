import { verifyRequestAuth } from "@/server/auth/verify-request";
import { withApi } from "@/server/http/route";
import { listOwnedSessions, toPublicSession } from "@/server/repos/sessions-repo";

/** 본인 세션 목록(최근 활동 순, 최대 50). */
export const GET = withApi(async (request) => {
  const auth = await verifyRequestAuth(request);
  const sessions = await listOwnedSessions(auth.uid);
  return Response.json({ sessions: sessions.map(toPublicSession) });
});
