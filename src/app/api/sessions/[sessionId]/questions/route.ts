import { z } from "zod";

import { getQuestionJudge } from "@/server/ai/get-judge";
import { verifyRequestAuth } from "@/server/auth/verify-request";
import { askQuestion } from "@/server/game/ask-question";
import { ApiError } from "@/server/http/api-error";
import { readJsonBody, withApi } from "@/server/http/route";
import { enforceRateLimit } from "@/server/repos/rate-limit-repo";
import { getOwnedSession, listSessionQuestions } from "@/server/repos/sessions-repo";
import { AskQuestionBodySchema, QUESTION_PAGE_SIZE } from "@/shared/game";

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

/** 질문 판정. 같은 requestId를 다시 보내면 저장된 결과를 돌려준다(재판정·재차감 없음). */
export const POST = withApi<RouteContext<"/api/sessions/[sessionId]/questions">>(
  async (request, { params }, traceId) => {
    const auth = await verifyRequestAuth(request);
    await enforceRateLimit(auth.uid, "question");
    const { sessionId } = await params;
    const { question, requestId } = await readJsonBody(request, AskQuestionBodySchema);
    const judge = getQuestionJudge();
    return Response.json(
      await askQuestion({ sessionId, uid: auth.uid, requestId, question, judge, traceId }),
    );
  },
);
