# Data Model
Firestore 클라이언트 접근은 전부 거부(ADR-003). 모든 읽기·쓰기는 서버(Admin SDK) 경유.

`cases/{caseId}`: title, intro, genre, difficulty, thumbnailUrl?, estimatedMinutes, published, sortOrder, contentVersion.
`caseSecrets/{caseId}/versions/{contentVersion}` (ADR-007): solution, facts[{id,statement}], characters, timeline, keyClues, hints[3], qaExamples[{question,verdict,rationale,clueId?}], scoringRubric[{id,description,points,required}], validation{status,issues,reviewedAt?}.
`users/{uid}`: createdAt,lastPlayedAt,displayName?.
`gameSessions/{sessionId}`: userId,caseId,caseVersion,status,questionCount,hintLevel,attemptCount,score?,startedAt,lastActivityAt,completedAt?,inFlight? (requestId,expiresAt,kind).
`gameSessions/{id}/questions/{qid}`: requestId,text,verdict,message,clueId?,createdAt.
`gameSessions/{id}/attempts/{aid}`: requestId,answer,criteriaResults,score,feedback,createdAt.
`gameSessions/{id}/requests/{requestId}`: kind,status,response?,createdAt — 멱등성 캐시(ADR-007).
`gameSessions/{id}/notes/main`: body(≤5,000자),updatedAt — 개인 노트, AI 질문과 분리(ADR-007).
`rateLimits/{uid}_{window}`: count,expiresAt — 고정 윈도우 레이트 리밋. 전역 일일 AI 호출 카운터 별도.

## Session status (ADR-004)
IN_PROGRESS → SOLVED(정답) | FAILED(3회 제출 모두 실패) | GAVE_UP(명시적 포기) | EXPIRED(마지막 활동 후 7일, 조회 시 서버가 전이).
종료 상태 4종 모두 진상 공개. 질문 40회 소진은 종료가 아님(질문만 차단, 힌트·제출·포기 가능).
사용자+사건당 IN_PROGRESS 세션 1개(이어하기).

## Counting & scoring
questionCount는 AI 판정이 확정된 질문만 증가(ADR-006). 점수는 rubric 합산만 사용, 정답 = 80점 이상 + 필수 항목 모두 충족. 힌트/질문/시도 수는 통계용(ADR-005).
State changes only on server. Case version pinned at session start to prevent mid-game answer changes.
