import { newRequestId, requestJson } from "@/lib/api-client";
import {
  ActiveSessionResponseSchema,
  AskQuestionResponseSchema,
  HintListResponseSchema,
  NoteResponseSchema,
  QuestionPageSchema,
  RevealHintResponseSchema,
  SaveNoteResponseSchema,
  SessionViewSchema,
  StartSessionResponseSchema,
} from "@/shared/game";

/** AuthProvider의 authFetch(Bearer 토큰 자동 첨부). */
export type AuthFetch = (input: string, init?: RequestInit) => Promise<Response>;

export function startSession(authFetch: AuthFetch, caseId: string) {
  return requestJson(
    () =>
      authFetch("/api/sessions", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ caseId, requestId: newRequestId() }),
      }),
    StartSessionResponseSchema,
  );
}

export function fetchActiveSession(authFetch: AuthFetch, caseId: string) {
  return requestJson(
    () => authFetch(`/api/me/sessions/active?caseId=${encodeURIComponent(caseId)}`),
    ActiveSessionResponseSchema,
  );
}

export function fetchSessionView(authFetch: AuthFetch, sessionId: string) {
  return requestJson(
    () => authFetch(`/api/sessions/${encodeURIComponent(sessionId)}`),
    SessionViewSchema,
  );
}

export function fetchOlderQuestions(authFetch: AuthFetch, sessionId: string, cursor: string) {
  return requestJson(
    () =>
      authFetch(
        `/api/sessions/${encodeURIComponent(sessionId)}/questions?cursor=${encodeURIComponent(cursor)}`,
      ),
    QuestionPageSchema,
  );
}

/** requestId는 호출자가 정한다: 실패 후 같은 질문을 다시 보낼 때 같은 값을 써야 중복 판정되지 않는다. */
export function askQuestion(
  authFetch: AuthFetch,
  sessionId: string,
  question: string,
  requestId: string,
) {
  return requestJson(
    () =>
      authFetch(`/api/sessions/${encodeURIComponent(sessionId)}/questions`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ question, requestId }),
      }),
    AskQuestionResponseSchema,
  );
}

export function fetchHints(authFetch: AuthFetch, sessionId: string) {
  return requestJson(
    () => authFetch(`/api/sessions/${encodeURIComponent(sessionId)}/hints`),
    HintListResponseSchema,
  );
}

export function revealHint(
  authFetch: AuthFetch,
  sessionId: string,
  level: number,
  requestId: string,
) {
  return requestJson(
    () =>
      authFetch(`/api/sessions/${encodeURIComponent(sessionId)}/hints`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ level, requestId }),
      }),
    RevealHintResponseSchema,
  );
}

export function fetchNote(authFetch: AuthFetch, sessionId: string) {
  return requestJson(
    () => authFetch(`/api/sessions/${encodeURIComponent(sessionId)}/notes`),
    NoteResponseSchema,
  );
}

/** keepalive: 페이지를 떠나는 중에도 요청이 끝까지 전송되도록 한다. */
export function saveNote(
  authFetch: AuthFetch,
  sessionId: string,
  body: string,
  { keepalive = false }: { keepalive?: boolean } = {},
) {
  return requestJson(
    () =>
      authFetch(`/api/sessions/${encodeURIComponent(sessionId)}/notes`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ body }),
        keepalive,
      }),
    SaveNoteResponseSchema,
  );
}
