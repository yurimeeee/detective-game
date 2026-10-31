# Data Model
Firestore 클라이언트 접근은 전부 거부(ADR-003). 모든 읽기·쓰기는 서버(Admin SDK) 경유.
스키마 코드: 공개 `src/shared/{ids,case,game}.ts`, 서버 전용 `src/server/schemas/{case-docs,session-docs}.ts`.
저장소: `src/server/repos/*` — 읽은 문서는 Timestamp→Date 변환 후 Zod로 검증하며, 손상 문서는 INTERNAL(문서 경로·필드 경로만 로그, 내용 비기록).

## IDs
- caseId: kebab-case `^[a-z0-9]+(-[a-z0-9]+)*$`, ≤64 (URL 파라미터 검증 공용)
- sessionId 등 문서 ID: `^[A-Za-z0-9_-]{1,64}$` (Firestore 자동 ID)
- requestId(멱등 키): `^[A-Za-z0-9_-]{8,64}$` (클라이언트 UUID 권장)

## Collections
`cases/{caseId}` — title(≤100), intro(≤2000), genre(mystery|crime|horror|everyday), difficulty(easy|medium|hard), estimatedMinutes(1–240), thumbnailUrl?(`/case-images/{id}.jpg`), published, sortOrder, contentVersion(≥1). `id`는 저장하지 않고 문서 ID 사용.
  - 공개 응답은 `PublicCaseSummarySchema`(화이트리스트) 통과 후 반환 → 문서에 잘못 섞인 필드도 제거됨.
  - `published=true`는 `setCasePublished()`만 설정하며, 현재 contentVersion의 진상이 APPROVED가 아니면 거부(PublishGateError).
`caseSecrets/{caseId}/versions/{contentVersion}` (ADR-007, 서버 전용) — caseId, contentVersion, solution, facts[{id:F\d+,statement}](id 중복 금지), characters[{name,description}], timeline[{time,event}], keyClues[{id,description}], hints[정확히 3], qaExamples[{question,verdict,rationale,clueId?}](clueId는 keyClues에 존재해야 함), scoringRubric[{id:R\d+,description,points,required}](합계 100, required ≥1개), validation{status,issues,reviewedAt?,reviewedBy?}.
  - 25+ 질문·논리 검사 등 공개 승인 게이트는 STEP 05 validate-case.
`users/{uid}` — createdAt, lastPlayedAt, displayName?(≤40). 세션 시작 시 생성·갱신.
`users/{uid}/activeSessions/{caseId}` — sessionId, createdAt — 사용자+사건당 진행 세션 포인터(ADR-019). 시작 트랜잭션만 읽고 쓴다. 가리키는 세션이 종료·만료되면 다음 시작 때 교체(별도 삭제 없음).
`gameSessions/{sessionId}` — userId, caseId, caseVersion, status, questionCount(0–35), hintLevel(0–3), earlyHintCount(0–3, 먼저 연 힌트 수), attemptCount(0–3), score?(0–100, 최고점), startedAt, lastActivityAt, completedAt?, inFlight?{requestId,kind:question|submit,expiresAt}, **version**(낙관적 동시성: 서버 쓰기마다 +1).
`gameSessions/{id}/questions/{qid}` — (qid = requestId, 이중 저장 차단) requestId, text(1–200, trim), verdict, message(≤500), clueId?, createdAt.
`gameSessions/{id}/attempts/{aid}` — (aid = requestId, 이중 저장 차단) requestId, answer(1–2000), criteriaResults[{criterionId,met,rationale}], score, passed, feedback(≤1000), createdAt.
`gameSessions/{id}/requests/{requestId}` — kind(start|question|hint|submit|give-up), status(PENDING|DONE|FAILED), fingerprint?(요청 내용 지문: 같은 ID로 다른 내용 거부), response?(공개 가능한 응답 본문만), createdAt, updatedAt — 멱등성 캐시(ADR-007).
`gameSessions/{id}/notes/main` — body(≤5,000자), updatedAt — 개인 노트, AI 질문과 분리(ADR-007). 저장해도 세션 문서는 변하지 않는다(ADR-021).
`feedback/{sessionId}_{requestId}` — userId, sessionId, caseId, caseVersion, category, message(≤1000), createdAt — 베타 피드백. 서버 전용, 콘솔에서 읽는다(ADR-024).
`rateLimits/{key}_{window}` — count, expiresAt(TTL 정책 대상) — 고정 윈도우 카운터. window는 시각을 윈도우 길이로 나눈 몫(UTC). key: `{uid}_{session|question|hint|note|submit|giveUp}`(분당), `{uid}_ai-{judge|grade}`, `global_ai-{judge|grade}`(하루). 서버 전용(ADR-023).

## Public views (클라이언트 전송)
- `PublicSession`: id, caseId, status, questionCount, hintLevel, earlyHintCount, attemptCount, startedAt, lastActivityAt, completedAt? (ISO). userId·inFlight·version·score 내부값 제외.
- `SessionRecord`(내 기록): PublicSession + caseTitle, score(최고점|null).
- `SessionResult`(종료 후에만): 진상, 시도별 답안·점수, 기준 설명·배점·필수·충족·근거.
- `PublicQuestion`: id, text, verdict, message, isKeyClue, createdAt. clueId 제외.

## Access rules (repository)
- 본인 세션만 조회·수정. 없음·타인 소유·잘못된 ID는 모두 404 NOT_FOUND(존재 여부 비노출).
- 미공개·없음·잘못된 caseId는 모두 동일하게 "없음".
- 세션 수정은 트랜잭션에서 읽기→소유권 확인→스키마 검증→version+1 쓰기(`updateOwnedSessionInTx`). 스키마 위반 시 쓰지 않음.

## Session status (ADR-004, `src/domain/session-machine.ts`)
IN_PROGRESS → SOLVED(정답) | FAILED(3회 제출 모두 실패) | GAVE_UP(명시적 포기) | EXPIRED(마지막 활동 후 7일, 조회 시 반영). 종료 상태 간 전이 없음.
종료 상태 4종 모두 진상 공개(`canRevealSolution`). 질문 35회 소진은 종료가 아님(질문만 차단).
사용자+사건당 IN_PROGRESS 세션 1개(이어하기) — `activeSessions` 포인터를 시작 트랜잭션에서 읽고 써서 보장(ADR-019). 만료된 세션은 다음 시작 때 EXPIRED로 저장.

## Content status (`src/domain/content-status.ts`)
DRAFT → REVISE | APPROVED | REJECTED · REVISE → DRAFT · APPROVED → REVISE(회수) · REJECTED 종료. APPROVED만 공개 가능.

## Counting & scoring
questionCount는 AI 판정이 확정된 질문만 증가(ADR-006). 점수(`src/domain/scoring.ts`)는 rubric 합산(루브릭에 없는 항목·중복 결과 무시, 결과 없는 항목은 미충족), 정답 = 80점 이상 + 필수 항목 모두 충족. 힌트/질문/시도 수는 통계용(ADR-005).

## Indexes (`firestore.indexes.json`)
cases: (published, sortOrder) · (published, genre, sortOrder) · (published, difficulty, sortOrder) · (published, genre, difficulty, sortOrder).
gameSessions: (userId, lastActivityAt desc). (userId, caseId, status)는 포인터 문서로 대체해 STEP 07에서 제거.
gameSessions/{id}/questions: createdAt 단일 필드 정렬만 사용(자동 인덱스).
에뮬레이터는 복합 인덱스를 강제하지 않으므로 실제 프로젝트 배포 시(STEP 12) 쿼리별 인덱스 누락을 재확인한다.
