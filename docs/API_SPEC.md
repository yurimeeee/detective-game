# API contract
All mutating endpoints require Firebase ID Token in Authorization Bearer header, Zod input, rate limits, ownership checks, consistent error shape {code,message,requestId}.
Errors: 401 UNAUTHENTICATED(누락·형식 오류·만료·변조 토큰 모두 동일), 400 INVALID_ARGUMENT, 403 FORBIDDEN, 404 NOT_FOUND, 409 CONFLICT, 429 RATE_LIMITED(`Retry-After` 초 포함), 500 INTERNAL(원문 비노출), 503 UNAVAILABLE(AI 실패 또는 전역 AI 상한 소진. 상한 소진은 `Retry-After` 포함). All API responses `cache-control: no-store`. 클라이언트가 연결을 끊은 요청은 499(서버 오류로 기록하지 않음). Optional `X-Request-Id` header ([A-Za-z0-9_-]{8,64}) is echoed as the trace id; otherwise the server generates one.
Rate limits(ADR-023, 사용자별 분당): POST /sessions 10, POST /questions 30, POST /hints 20, PUT /notes 60, POST /submit 10, POST /give-up 10, POST /feedback 5. 인증 직후 검사하므로 잘못된 본문도 횟수에 포함되고, 저장된 응답을 돌려주는 재전송도 포함된다. 실제 AI 호출 예산(하루): 사용자별 판정 300·채점 30(429), 전역 기본 판정 2000·채점 200(503, `AI_DAILY_JUDGE_LIMIT`·`AI_DAILY_GRADE_LIMIT`, 0이면 차단). 예산에 막힌 요청은 질문·제출 횟수를 차감하지 않으며 같은 requestId로 다시 보낼 수 있다.
App Check(ADR-024): `APP_CHECK_ENFORCE=true`이면 인증 API는 `X-Firebase-AppCheck` 헤더를 요구한다. 없거나 거부되면 403 FORBIDDEN. 기본은 꺼짐.
POST /api/sessions/:id/feedback {requestId,category,message} → 201 {ok:true} (STEP 12, ADR-024)
  - category: JUDGMENT|GRADING|CONTENT|BUG|OTHER. message는 공백 제거 후 1–1000자. 세션 상태와 무관하게 소유자만. 같은 requestId는 한 건만 저장.
GET /api/me → {uid,isAnonymous} (auth check, STEP 03)
GET /api/cases?genre=&difficulty=&sort= → {cases: PublicCaseSummary[]} (인증 불필요, STEP 06)
  - genre: mystery|crime|horror|everyday, difficulty: easy|medium|hard, sort: recommended(기본, sortOrder)|easy-first|short-first. 빈 값 = 전체. 알 수 없는 값·같은 키 반복 → 400 INVALID_ARGUMENT. 무관한 키는 무시.
  - PublicCaseSummary = {id,title,intro,genre,difficulty,estimatedMinutes,thumbnailUrl?} — 화이트리스트 외 필드(published, sortOrder, contentVersion, 비밀)는 응답하지 않음. 최대 100건.
GET /api/cases/:caseId → {case: PublicCaseSummary} (인증 불필요). 미공개·없음·잘못된 ID는 모두 동일한 404 `{code:"NOT_FOUND",message:"사건을 찾을 수 없습니다."}`
POST /api/sessions {caseId,requestId} → 201 {session: PublicSession, resumed:false} | 200 {session, resumed:true} (STEP 07)
  - 같은 사건의 IN_PROGRESS 세션이 있으면 그것을 반환. 동시 요청도 세션 하나로 수렴(포인터 트랜잭션, ADR-019). requestId는 형식 검증·추적용.
  - 시작 시 사건의 contentVersion을 세션에 고정. 미공개·없음·잘못된 caseId 404 "사건을 찾을 수 없습니다.", 비밀 버전 누락 503, 본문 오류(JSON·스키마·16KB 초과) 400.
GET /api/sessions/:id → {session: PublicSession, case: PublicCaseSummary, questions: PublicQuestion[](오래된→최신, 최근 20개), nextCursor?} — 본인만. 타인·없음·잘못된 ID 동일 404. 진행 중 사건이 비공개로 바뀌어도 열람 가능.
GET /api/sessions/:id/questions?cursor=&limit= → {questions, nextCursor?} — 이전 페이지. cursor는 직전 nextCursor(이 세션의 질문 ID), limit 1–20(기본 20). 잘못된 커서·limit 400.
POST /api/sessions/:id/questions {question,requestId} → {verdict,message,isKeyClue,questionCount,hintLevel,question: PublicQuestion} (clueId는 응답하지 않음, ADR-007; STEP 08, ADR-020)
  - question은 공백 제거 후 1–200자. message는 판정별 서버 고정 문구. question.id는 requestId.
  - 같은 requestId 재전송 → 저장된 결과(재판정·재차감 없음). 같은 requestId에 다른 질문 → 400.
  - 409 CONFLICT: 다른 판정 진행 중 · 질문 35회 소진 · 종료된 세션 · 판정 중 세션 종료. 404: 타인·없음·잘못된 ID. 400: 입력 오류·모델이 판정 거부. 503: 판정 실패·시간 초과. 실패는 모두 questionCount를 늘리지 않으며 같은 requestId로 재시도할 수 있다.
POST /api/sessions/:id/hints {requestId,level} → {hintLevel,hintText} (STEP 09, ADR-021). 자동 공개 전에 직접 여는 호출이며 최종 점수에서 10점을 깎는다(ADR-025).
  - level은 공개하려는 단계(1–3)로 현재 단계 + 1이어야 한다. 건너뛰기·이미 공개한 단계·모두 공개·종료된 세션은 409. 같은 requestId 재전송은 저장된 결과. 같은 requestId에 다른 단계·다른 종류의 요청은 400. 비밀 버전 누락 503(단계 유지). 타인·없음·잘못된 ID 404.
GET /api/sessions/:id/hints → {hints: [{level,text}]} — 공개된 단계만(새로고침 복구용). 종료 후에도 조회 가능. 타인·없음 404.
POST /api/sessions/:id/submit {answer,requestId} → {score,isCorrect,feedback,attemptsRemaining,status} (STEP 10, ADR-022)
  - answer는 공백 제거 후 1–2000자. score는 이번 시도 점수, feedback은 서버 고정 문구. 진상·기준·채점 근거는 포함하지 않는다(종료 시에도 `GET /result`로 조회).
  - 같은 requestId 재전송 → 저장된 결과. 같은 requestId에 다른 답안·다른 종류의 요청 → 400.
  - 409 CONFLICT: 다른 판정·채점 진행 중 · 제출 3회 소진 · 종료된 세션 · 채점 중 포기. 404: 타인·없음·잘못된 ID. 400: 입력 오류·모델이 채점 거부. 503: 채점 실패·시간 초과·항목이 맞지 않는 모델 출력. 실패는 모두 attemptCount를 늘리지 않으며 같은 requestId로 재시도할 수 있다.
POST /api/sessions/:id/give-up {requestId} → {session: PublicSession} — 같은 requestId 재전송은 저장된 결과. 이미 끝난 세션의 새 요청 409. 진행 중인 AI 호출의 결과는 저장되지 않는다.
GET /api/sessions/:id/notes → {body,updatedAt} — 노트가 없으면 {body:"",updatedAt:null}. 타인·없음 404.
PUT /api/sessions/:id/notes {body} → {updatedAt} — 전체 덮어쓰기(≤5,000자, 공백 보존, 빈 문자열 허용, 초과 400). 종료 후에도 가능. requestId 없음(같은 내용 재전송 결과 동일). 세션 문서를 바꾸지 않으며 판정 AI에 전달되지 않는다.
GET /api/sessions/:id/result → {session,case,score(최고점|null),isCorrect,solution,attempts:[{id,answer,score,passed,createdAt,criteria:[{description,points,required,met,rationale}]}]} — 종료 상태(SOLVED/FAILED/GAVE_UP/EXPIRED)에서만. 진행 중 403. 타인·없음 404. 통계는 session의 questionCount·hintLevel·attemptCount.
GET /api/me/sessions → {sessions: (PublicSession & {caseTitle,score|null})[]} 본인 세션, 최근 활동 순 최대 50
GET /api/me/sessions/active?caseId= → {session: PublicSession | null} 해당 사건의 진행 중 세션(상세 화면 "이어하기"). caseId 형식 오류 400.
All requests should reject unauthenticated/unauthorized/invalid state and duplicates safely.
