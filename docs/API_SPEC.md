# API contract
All mutating endpoints require Firebase ID Token in Authorization Bearer header, Zod input, rate limits, ownership checks, consistent error shape {code,message,requestId}.
GET /api/cases?genre=&difficulty= → public case summaries only
GET /api/cases/:caseId → public case details only
POST /api/sessions {caseId,requestId} → {sessionId,status}; 같은 사건의 IN_PROGRESS 세션이 있으면 그것을 반환
GET /api/sessions/:id → owner-only public session state + questions
POST /api/sessions/:id/questions {question,requestId} → {verdict,message,isKeyClue,questionCount} (clueId는 응답하지 않음, ADR-007)
POST /api/sessions/:id/hints {requestId} → {hintLevel,hintText}
POST /api/sessions/:id/submit {answer,requestId} → {score,isCorrect,feedback,attemptsRemaining,status}; no solution unless terminal
POST /api/sessions/:id/give-up {requestId} → terminal state
GET /api/sessions/:id/notes → {body,updatedAt}
PUT /api/sessions/:id/notes {body} → {updatedAt}
GET /api/sessions/:id/result → terminal-only (SOLVED/FAILED/GAVE_UP/EXPIRED) score, solution, stats
GET /api/me/sessions → owner-only session list
All requests should reject unauthenticated/unauthorized/invalid state and duplicates safely.
