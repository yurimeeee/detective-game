import { ApiError } from "@/server/http/api-error";
import { withApi } from "@/server/http/route";
import { listPublishedCases } from "@/server/repos/cases-repo";
import { parseCaseListQuery } from "@/shared/case";

/** 공개 사건 목록. 로그인 없이 조회 가능하며 공개 필드만 반환한다. */
export const GET = withApi(async (request) => {
  const query = parseCaseListQuery(new URL(request.url).searchParams);
  if (!query.success) {
    throw new ApiError("INVALID_ARGUMENT", "알 수 없는 필터 값입니다.", "invalid case list query");
  }
  return Response.json({ cases: await listPublishedCases(query.data) });
});
