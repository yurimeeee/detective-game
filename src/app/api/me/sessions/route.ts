import { verifyRequestAuth } from "@/server/auth/verify-request";
import { withApi } from "@/server/http/route";
import { listOwnedSessions, toSessionRecords } from "@/server/repos/sessions-repo";

/** 본인 세션 기록(최근 활동 순, 최대 50). */
export const GET = withApi(async (request) => {
  const auth = await verifyRequestAuth(request);
  return Response.json({ sessions: await toSessionRecords(await listOwnedSessions(auth.uid)) });
});
