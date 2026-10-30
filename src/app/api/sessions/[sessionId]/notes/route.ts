import { verifyRequestAuth } from "@/server/auth/verify-request";
import { readJsonBody, withApi } from "@/server/http/route";
import { getNote, saveNote } from "@/server/repos/notes-repo";
import { enforceRateLimit } from "@/server/repos/rate-limit-repo";
import { getOwnedSession } from "@/server/repos/sessions-repo";
import { SaveNoteBodySchema } from "@/shared/game";

export const GET = withApi<RouteContext<"/api/sessions/[sessionId]/notes">>(
  async (request, { params }) => {
    const auth = await verifyRequestAuth(request);
    const { sessionId } = await params;
    const session = await getOwnedSession(sessionId, auth.uid);
    return Response.json(await getNote(session.id));
  },
);

/** 노트 전체를 덮어쓴다(같은 내용을 다시 보내도 결과가 같다). */
export const PUT = withApi<RouteContext<"/api/sessions/[sessionId]/notes">>(
  async (request, { params }) => {
    const auth = await verifyRequestAuth(request);
    await enforceRateLimit(auth.uid, "note");
    const { sessionId } = await params;
    const { body } = await readJsonBody(request, SaveNoteBodySchema);
    const session = await getOwnedSession(sessionId, auth.uid);
    return Response.json(await saveNote(session.id, body));
  },
);
