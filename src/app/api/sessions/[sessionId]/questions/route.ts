import { z } from "zod";

import { verifyRequestAuth } from "@/server/auth/verify-request";
import { ApiError } from "@/server/http/api-error";
import { withApi } from "@/server/http/route";
import { getOwnedSession, listSessionQuestions } from "@/server/repos/sessions-repo";
import { QUESTION_PAGE_SIZE } from "@/shared/game";

const QuerySchema = z.object({
  cursor: z.string().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(QUESTION_PAGE_SIZE).default(QUESTION_PAGE_SIZE),
});

/** 이전 질문 페이지. cursor는 직전 응답의 nextCursor. */
export const GET = withApi<RouteContext<"/api/sessions/[sessionId]/questions">>(
  async (request, { params }) => {
    const auth = await verifyRequestAuth(request);
    const { sessionId } = await params;
    const search = new URL(request.url).searchParams;
    const query = QuerySchema.safeParse({
      cursor: search.get("cursor") ?? undefined,
      limit: search.get("limit") ?? undefined,
    });
    if (!query.success) throw new ApiError("INVALID_ARGUMENT", undefined, "invalid page query");
    const session = await getOwnedSession(sessionId, auth.uid);
    return Response.json(await listSessionQuestions(session.id, query.data));
  },
);
