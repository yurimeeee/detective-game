import { ApiError } from "@/server/http/api-error";
import { withApi } from "@/server/http/route";
import { getPublishedCase } from "@/server/repos/cases-repo";

/** 공개 사건 상세. 미공개·없음·잘못된 ID는 모두 같은 404로 응답한다. */
export const GET = withApi<RouteContext<"/api/cases/[caseId]">>(async (_request, { params }) => {
  const { caseId } = await params;
  const found = await getPublishedCase(caseId);
  if (!found) throw new ApiError("NOT_FOUND", "사건을 찾을 수 없습니다.");
  return Response.json({ case: found.summary });
});
