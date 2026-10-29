import { verifyRequestAuth } from "@/server/auth/verify-request";
import { withApi } from "@/server/http/route";

/** 인증 확인용: 토큰의 uid와 익명 여부만 반환한다. */
export const GET = withApi(async (request) => {
  const auth = await verifyRequestAuth(request);
  return Response.json({ uid: auth.uid, isAnonymous: auth.isAnonymous });
});
