import { verifyRequestAuth } from "@/server/auth/verify-request";
import { ApiError } from "@/server/http/api-error";
import { withApi } from "@/server/http/route";
import { getActiveSession, toPublicSession } from "@/server/repos/sessions-repo";
import { CaseIdSchema } from "@/shared/ids";

/** 사건 상세의 '이어하기' 표시용: 해당 사건의 진행 중 세션 또는 null. */
export const GET = withApi(async (request) => {
  const auth = await verifyRequestAuth(request);
  const caseId = CaseIdSchema.safeParse(new URL(request.url).searchParams.get("caseId"));
  if (!caseId.success) throw new ApiError("INVALID_ARGUMENT", undefined, "invalid caseId");
  const session = await getActiveSession(auth.uid, caseId.data);
  return Response.json({ session: session ? toPublicSession(session) : null });
});
