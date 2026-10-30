import { newRequestId, requestJson } from "@/lib/api-client";
import {
  ActiveSessionResponseSchema,
  QuestionPageSchema,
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
