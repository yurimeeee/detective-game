import { verifyRequestAuth } from "@/server/auth/verify-request";
import { withApi } from "@/server/http/route";
import { getCaseSummaryForSession } from "@/server/repos/cases-repo";
import {
  getOwnedSession,
  listSessionQuestions,
  toPublicSession,
} from "@/server/repos/sessions-repo";

/** 본인 세션의 공개 상태, 사건 공개 정보, 최근 질문 한 페이지. 타인·없음은 같은 404. */
export const GET = withApi<RouteContext<"/api/sessions/[sessionId]">>(
  async (request, { params }) => {
    const auth = await verifyRequestAuth(request);
    const { sessionId } = await params;
    const session = await getOwnedSession(sessionId, auth.uid);
    const [caseSummary, page] = await Promise.all([
      getCaseSummaryForSession(session.caseId),
      listSessionQuestions(session.id),
    ]);
    return Response.json({ session: toPublicSession(session), case: caseSummary, ...page });
  },
);
