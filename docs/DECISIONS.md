# Architecture Decision Records

Record decisions as: date / context / options / decision / consequences / rollback.
상태: **Accepted**(확정) · **Proposed**(STEP 00 제안, 사용자 확인 필요)

---

## ADR-001 패키지 매니저와 Node 버전 — Accepted (2026-10-30)
- 날짜: 2026-10-30
- 맥락: 로컬 Node v20.19.5, npm 10.8.2, pnpm 10.33.4 설치됨. Vercel은 Node 20/22 지원.
- 선택지: npm / pnpm.
- 결정: **pnpm** + `packageManager` 필드 고정. 모든 의존성 정확한 버전(`save-exact`) + lockfile.
- 개정(2026-10-30, STEP 01): Node 20 → **Node 24 LTS**. 사유: Node 20은 2026-04 EOL, shadcn의 `cn` 패키지가 Node ≥22 요구. `.nvmrc=24`, `engines: >=24 <25`, `engine-strict`. 시스템 기본 Node(20.19.5)는 변경하지 않고 nvm으로 v24.22.2 추가 설치.
- 결과: 설치 재현성↑. Vercel이 lockfile로 pnpm 자동 감지.
- 롤백: lockfile 삭제 후 npm install.

## ADR-002 기존 문서 디렉터리 위에 앱 스캐폴드 — Accepted (2026-10-30)
- 맥락: 저장소 루트에 docs/prompts/content 등이 있어 `create-next-app .`이 충돌로 거부될 수 있음.
- 결정: 스크래치 디렉터리에서 스캐폴드 → 생성 파일만 루트로 이동. 기존 README.md는 덮어쓰지 않고 앱 실행 가이드를 병합.
- 롤백: 이동한 파일 제거.

## ADR-003 Firestore 클라이언트 접근 = 전면 거부 — Accepted (2026-10-30)
- 맥락: ARCHITECTURE.md는 "공개 사건은 public API/Rules로 조회 가능"이라고 둘 다 허용. 모든 쓰기는 서버 전용.
- 선택지: (A) Rules로 `cases`(published) 및 본인 세션 읽기 허용 (B) 모든 컬렉션 클라이언트 read/write 거부, 전부 Route Handler 경유.
- 결정: **(B)**. 공격 표면 최소화, 진상 노출 경로를 서버 한 곳으로 집중. Rules 테스트는 "모든 경로 거부"를 전수 검증.
- 결과: 실시간 리스너 미사용(MVP 불필요). 서버 부하 약간 증가.
- 롤백: Rules에 `cases` published read만 추가.

## ADR-004 세션 상태 모델 보완 — Accepted (2026-10-30)
- 맥락: 문서의 종료 상태는 SOLVED/GAVE_UP/EXPIRED. 그러나 **3회 제출 모두 실패**, **40회 질문 소진** 시 상태와 진상 공개 여부가 정의되지 않음. EXPIRED 발생 조건도 미정.
- 결정:
  - 3회 실패 → `FAILED`(종료 상태, 진상 공개). 
  - 질문 40회 소진 → 종료하지 않음. 질문만 막고 힌트·제출·포기는 가능.
  - `EXPIRED` → 마지막 활동 후 7일 경과 시 조회 시점에 서버가 전이(배치 불필요). 진상 공개 여부는 GAVE_UP과 동일하게 공개.

## ADR-005 점수 정책 — Accepted (2026-10-30)
- 맥락: "80점 이상 + 필수조건 충족 = 정답". 힌트 사용/질문 수/시도 횟수가 점수에 영향을 주는지 미정.
- 결정: 판정 점수(rubric 합산)와 정답 여부는 순수 rubric 기준. 힌트/질문/시도 수는 결과 화면 통계로만 표시(감점 없음). 랭킹이 없는 MVP이므로 단순화.

## ADR-006 질문 카운트 규칙 — Accepted (2026-10-30)
- 결정: AI 판정이 성공적으로 확정된 질문만 `questionCount` 증가(CLARIFY/UNKNOWN 포함). 입력 검증 실패·AI 오류·타임아웃은 증가하지 않음. 동일 requestId 재요청은 저장된 결과 반환(재호출·재과금 없음).

## ADR-007 데이터 모델 보완 — Accepted (2026-10-30)
- 버전 고정: 세션은 `caseVersion`을 고정하지만 현재 `caseSecrets/{caseId}`는 단일 문서라 이전 버전 진상을 보존하지 못함 → `caseSecrets/{caseId}/versions/{contentVersion}` 하위 문서로 저장.
- 노트(STEP 09): `gameSessions/{id}/notes/main` 단일 문서(본문 ≤ 5,000자), 서버 API 경유 저장. `GET/PUT /api/sessions/:id/notes`(API_SPEC 반영).
- 멱등성: `gameSessions/{id}/requests/{requestId}` 문서에 결과 캐시(kind, status, response).
- 이어하기: 사용자+사건당 IN_PROGRESS 세션 1개. `POST /api/sessions`는 기존 진행 세션이 있으면 그것을 반환.
- 레이트 리밋: 외부 저장소 없이 Firestore `rateLimits/{uid}_{window}` 카운터(고정 윈도우). 비용 상한은 일일 전역 AI 호출 카운터.
- clueId 응답: 클라이언트에 clueId를 내리면 단서 개수·ID 구조가 유추될 수 있음 → 응답에는 `isKeyClue: boolean`만 포함(API_SPEC 반영).

## ADR-008 AI 모델 선택 — Accepted (2026-10-31)
- 제안: 질문 판정은 비용/지연을 고려해 Haiku급, 채점은 정확도 우선 Sonnet급. 개발/CI는 mock adapter만 사용하며 실제 API 호출은 사용자 승인 후 소액 스모크로만.
- 판정 확정(STEP 08): `claude-haiku-5-5`(입력 $0.10 / 출력 $0.50 per MTok, 2026-10 기준), `AI_JUDGE_MODEL`로 교체 가능. 실제 품질 측정 전 잠정값이며 회귀 실측에서 부족하면 올린다.
- 이 모델은 `temperature`를 받지 않는다(400). 계획했던 "temperature 0"은 구조화 출력 + `effort: low` + 지침으로 대체한다. 같은 질문의 판정 일관성은 회귀 실측으로 확인해야 한다.
- 채점 확정(STEP 10): `claude-sonnet-5-5`(입력 $2 / 출력 $10 per MTok, 2026-10 기준), `effort: high`, `AI_GRADER_MODEL`로 교체 가능. 실제 품질 측정 전 잠정값. 서버 측 대체(`fallbacks: "default"`, 베타 `server-side-fallback-2026-07-01`)를 켰다: 안전 분류기가 거절한 일부 범주를 다른 모델로 재시도한다. Claude API 전용이므로 다른 플랫폼이나 다른 모델로 바꾸면 이 설정을 재검토해야 한다.

## ADR-009 단계별 커밋 — Accepted (2026-10-30)
- 결정: 각 STEP 검증 완료 후 `main`에 로컬 커밋 1개 이상(`[STEP NN] ...`). push는 사용자 요청 시에만.

## ADR-010 Next.js 16.4 기본 구성 유지 — Accepted (2026-10-30)
- 맥락: create-next-app 16.4.3 기본값이 `cacheComponents: true`, `partialPrefetching: true`, Tailwind 4를 PostCSS 대신 `@tailwindcss/turbopack` loader로 처리.
- 결정: 기본값 유지. 세션·인증 등 사용자별 동적 데이터는 캐시하지 않도록 STEP 06~07에서 캐시 경계를 명시적으로 설계(`"use cache"`는 공개 사건 목록에만 검토).
- 위험: 비공개 데이터가 공유 캐시에 들어가면 P0 → 캐시 대상은 공개 스키마 통과 데이터로 한정.
- 롤백: next.config.ts에서 옵션 제거.

## ADR-011 shadcn/ui base-nova(Base UI) 프리셋 — Accepted (2026-10-30)
- 맥락: shadcn 4.23 기본 프리셋은 Radix 대신 `@base-ui/react`, 클래스 병합은 `clsx+tailwind-merge` 대신 `cn` 패키지(shadcn 메인테이너 배포, npm 확인).
- 결정: 기본 프리셋 사용. 색상 토큰은 STEP 02에서 MIGUNG 팔레트로 교체.
- 롤백: `components.json` style 변경 후 컴포넌트 재생성.

## ADR-012 단일 다크 테마와 색상 사용 규칙 — Accepted (2026-10-30)
- 맥락: 지정 팔레트(딥네이비 #101827, 보조네이비 #202C46, 아이보리 #F6F3EB, 골드 #F4CE75, 버건디 #8A343F)는 어두운 배경 기준.
- 결정: 라이트 모드 없이 단일 다크 테마(`<html class="dark">`, `color-scheme: dark`). `next-themes` 미사용·제거.
  - 원색 토큰 `--migung-*` → shadcn 의미 토큰(`--background`, `--primary` 등)에 매핑.
  - 버건디는 네이비 위 글자 대비가 약 2:1이므로 **배경 전용**(위험 버튼·NO 판정 배지, 아이보리 글자). 오류 글자는 `--destructive-text`(#EBA3AB) 사용. shadcn button/badge destructive 변형을 이 규칙에 맞게 수정.
  - 보조 텍스트 `--migung-ivory-muted`(#B9B4A7) 추가. 대비는 `tests/unit/theme-contrast.test.ts`에서 4.5:1 이상 검증.
- 글꼴: 라틴은 Geist, 한글은 시스템 글꼴 스택(Apple SD Gothic Neo / Noto Sans KR / Malgun Gothic). 웹폰트 추가는 성능 검토 후 결정.
- 롤백: globals.css 토큰 교체.

## ADR-013 모바일 하단 고정 입력과 키보드 대응 — Accepted (2026-10-30)
- 결정: 플레이 화면은 `100dvh - 헤더` 고정 높이 그리드. 질문 기록만 내부 스크롤, 입력창은 하단 고정 + `env(safe-area-inset-bottom)`. viewport `viewportFit: cover`, `interactiveWidget: resizes-content`(Chromium 계열에서 키보드가 열리면 레이아웃 축소).
- 한계: iOS Safari는 `interactive-widget`을 지원하지 않음 → 실기기 확인은 STEP 11/12 수동 QA 항목.
- 입력: Enter 전송, Shift+Enter 줄바꿈, 한글 IME 조합 중(`isComposing`) Enter는 전송하지 않음.

## ADR-014 Cache Components 하에서의 클라이언트 훅·params — Accepted (2026-10-30)
- 결정: 동적 라우트의 `params`는 페이지 최상단에서 await하지 않고 `<Suspense>` 하위 컴포넌트에서 await. `usePathname()`을 쓰는 내비는 `<Suspense>`로 감싸고 활성 표시 없는 정적 폴백 제공. 결과적으로 `/cases/[caseId]`, `/play/[sessionId]`, `/result/[sessionId]`는 Partial Prerender(정적 셸 + 스트리밍).

## ADR-015 Firebase 인증 구성 — Accepted (2026-10-30)
- **로그인 시점**: 앱 로드 시 자동 익명 로그인하지 않음. 저장된 세션만 복원(`onIdTokenChanged`)하고, "사건 시작하기" 등 필요한 시점에 `ensureSignedIn()`으로 익명 로그인 → 크롤러·이탈 방문자에 의한 익명 계정 생성 감소. 동시 호출은 하나의 로그인으로 합침.
- **재시도**: 네트워크/내부 오류(`auth/network-request-failed` 등)만 3회 지수 백오프(500ms→1s). 그 외는 즉시 실패, 토스트에 "다시 시도" 제공.
- **영속화**: `browserLocalPersistence`(localStorage). 기본 IndexedDB 영속화는 부하 시 로그아웃 직후 새로고침하면 이전 사용자가 복원되는 경쟁이 E2E로 재현됨(6회 중 4회) → 교체 후 50/50 통과. 토큰이 JS에서 접근 가능한 점은 IndexedDB와 동일(XSS 방어는 별도 필요).
- **API 인증**: `Authorization: Bearer <ID token>`만 허용, 서버 `verifyIdToken`. 누락·형식 오류·만료·변조는 모두 동일한 401 `UNAUTHENTICATED`(사유는 서버 로그에만). `checkRevoked`는 사용하지 않음(익명 계정, 요청당 추가 조회 비용) — 계정 정지 기능이 생기면 재검토. 클라이언트 `authFetch`는 401 시 토큰 강제 갱신 후 1회 재시도.
- **에뮬레이터 한계와 운영 가드**: 에뮬레이터 모드의 Admin SDK는 ID 토큰 **서명을 검증하지 않음**(통합 테스트 대조군으로 확인). 따라서 서버는 `VERCEL_ENV=production` 또는 `APP_ENV=production`에서 `FIREBASE_*_EMULATOR_HOST`가 설정되면 기동을 거부하고, 클라이언트도 `NEXT_PUBLIC_VERCEL_ENV=production`에서 에뮬레이터 설정을 거부. 실제 서명 검증은 STEP 12 실환경 스모크에서 확인 필요.
- **클라이언트 SDK 범위**: `firebase/auth`만 사용. Firestore 클라이언트 SDK는 번들에 포함하지 않음(ADR-003).
- **에뮬레이터 실행**: firebase-tools를 devDependency로 고정(15.34.2). Java 21+ 필요 → `scripts/with-java.mjs`가 JAVA_HOME/PATH/java_home/Homebrew에서 21+ JDK를 찾아 실행. 프로젝트 ID `demo-migung`(demo- 접두사: 실제 Google 서비스 접근 불가).

## ADR-016 데이터 계층 구조 — Accepted (2026-10-30)
- 스키마 분리: 공개 스키마는 `src/shared`(클라이언트 번들 가능), 비밀 포함 문서 스키마는 `src/server/schemas`(`server-only`). 순수 규칙(상태 전이·채점·검수 상태)은 `src/domain`(비밀·I/O 없음).
- 저장 문서 읽기는 항상 Zod 검증. 공개 응답은 화이트리스트 스키마 `parse()`로 생성(저장 문서의 잘못된 필드 유출 차단).
- 동시성: 세션 문서에 `version` 필드. 트랜잭션 내 읽기·검증·version+1. Admin SDK 트랜잭션은 충돌 시 자동 재시도하므로 동시 갱신 유실 없음(통합 테스트로 확인).
- Firestore `ignoreUndefinedProperties: true` — 옵셔널 필드 제거(예: inFlight 해제)를 undefined로 표현.
- 404 통일: 타인 세션·미공개 사건은 "없음"과 구분하지 않는다.
- 만료는 배치 없이 조회 시 계산(`applyExpiry`). 영속화는 다음 쓰기에서.
- 점수는 시도별 최고점을 세션 score로 유지.
- 보류: 사용자+사건당 진행 세션 유일성(동시 시작 경쟁)은 STEP 07에서 결정적 ID 포인터 문서 또는 트랜잭션 쿼리로 구현.

## ADR-017 사건 콘텐츠 파이프라인 — Accepted (2026-10-30)
- 원본: `content/cases/{id}.json`(공개+비공개 한 파일) + `content/regression/{id}.json` + `content/reviews/{id}.md`. 시드가 `cases`/`caseSecrets/{id}/versions/{v}`로 분리 저장.
- 공개 조건: 검증 오류 0 + `validation.status=APPROVED` + `reviewedAt`·`reviewedBy` 기록 + 열린 issues 없음. 저장소의 `setCasePublished` 게이트를 한 번 더 통과.
- 버전: 같은 contentVersion의 비밀을 다른 내용으로 덮어쓰지 않음(진행 세션의 고정 정답 보호). 수정은 버전 증가 → 새 버전 추가, 이전 버전 보존. 버전 역행 차단.
- 회수: 파일이 APPROVED가 아니게 되면 시드가 비공개 전환. 데이터 삭제는 하지 않음.
- 시드 대상: 에뮬레이터(`FIRESTORE_EMULATOR_HOST` + `demo-` 프로젝트)만. 실프로젝트 시드는 STEP 12 승인 후.
- 회귀 데이터 판정 규칙: verdict는 **질문 명제의 참/거짓**("돈을 내지 않았나요?" → 명제 거짓 → NO). 한국어 부정 의문문 응답 관례와 다를 수 있어 STEP 08 응답 문구는 명제를 풀어 말하도록 설계.
- 작성자(Claude)는 APPROVED로 바꾸지 않는다. 현재 단위 테스트는 디스크의 사건 파일이 APPROVED가 아님을 확인한다 — 사람이 승인하면 이 테스트를 "APPROVED면 reviewedBy가 Claude가 아님" 검사로 교체한다.
- 첫 사건 `paid-but-took-nothing`은 사용자 요청에 따라 Claude API 없이 Claude가 직접 작성·자체 적대적 검토(독립 검토 아님). DRAFT.
- 2026-10-31: 사용자 yurimeeee가 사건 6개를 대화에서 일괄 승인했고, 그 지시로 Claude가 파일에 APPROVED를 기록했다. 위 테스트는 "APPROVED면 reviewedBy가 있고 Claude가 아님" 검사로 교체했다.
- 2026-10-31: 사용자 요청으로 `paid-but-took-nothing`을 포함한 초안을 모두 폐기하고, 짧은 상황에서 진상을 맞히는 형식의 사건 6개로 교체했다. 루브릭은 필수 키워드 3개로 구성한다. 테스트 픽스처 기본값은 `snoring-passenger`.

## ADR-018 사건 탐색·상세 화면 — Accepted (2026-10-30)
- 렌더링: 목록·상세는 서버 컴포넌트가 저장소(`cases-repo`)를 직접 호출한다(자기 API를 HTTP로 다시 부르지 않음). 공개 API(`/api/cases*`)는 같은 저장소 함수를 쓰는 외부 계약.
- 캐시: 사용하지 않음(`use cache` 없음). 공개 여부 변경이 즉시 반영돼야 하고(회수 시 노출 지속 방지) 사건 수가 적다. Firestore 클라이언트는 요청마다 난수를 생성하므로 Cache Components 사전 렌더링에서 제외하기 위해 데이터 조회 전 `connection()` 호출. 트래픽이 커지면 `use cache` + 시드 시 태그 무효화를 재검토.
- 필터·정렬: URL 쿼리(`?genre=&difficulty=&sort=`)와 일반 링크로 구현. 자바스크립트 없이 동작, 주소 공유·뒤로가기 지원. 선택 상태는 `aria-current="true"`. 기본값(전체·추천순)은 주소에서 생략.
- 정렬: Firestore는 `sortOrder`로만 조회(기존 복합 인덱스 사용), 쉬운 순·짧은 순은 서버 메모리에서 안정 정렬(최대 100건). 사건이 100건을 넘으면 페이지네이션과 인덱스 추가 필요.
- 잘못된 쿼리: API는 400, 페이지는 오류 대신 "필터 값이 올바르지 않습니다" + 초기화 링크(복구 가능한 상태).
- 상세의 시작/이어하기: 이어하기는 사용자별 진행 세션 조회가 필요하므로 STEP 07에서 세션 API와 함께 연결. STEP 06은 시작 버튼(익명 로그인 후 미리보기 플레이)만 유지.
- 카드 제목은 `h2`(목록 h1 아래 제목 탐색 지원).
- Admin Firestore 초기화: Next가 라우트 핸들러와 페이지를 별도 모듈로 묶어 `getAdminDb`가 모듈 사본마다 `settings()`를 다시 호출해 500이 나던 문제를 E2E에서 발견 → 인스턴스에 `Symbol.for` 표식으로 한 번만 설정. (Admin SDK의 `initializeFirestore`는 `preferRest`만 받아 사용 불가.)
- E2E 데이터: Playwright `globalSetup`이 에뮬레이터 Firestore를 비우고 테스트 전용 사건(`tests/e2e/seed-data.ts`: 공개 3, 미공개 1, 비밀 표식 포함)을 넣는다. 실제 콘텐츠는 시드하지 않는다.

## ADR-019 게임 세션 시작·이어하기·플레이 화면 — Accepted (2026-10-30)
- 진행 세션 유일성: `users/{uid}/activeSessions/{caseId}` 포인터 문서. 시작 트랜잭션에서 포인터·사건·사용자 문서를 읽고, 가리키는 세션이 IN_PROGRESS면 그대로 반환, 아니면 새 세션 생성 + 포인터 교체. Admin SDK 트랜잭션은 읽은 문서에 잠금을 걸어 동시 시작이 직렬화됨(통합 테스트: 동시 5건 → 세션 1개). 쿼리 기반(userId+caseId+status) 대안은 트랜잭션 내 쿼리 잠금 범위가 불명확해 기각, 해당 인덱스 제거.
- 시작의 멱등성: 사용자+사건 포인터로 보장되므로 `requests/{requestId}` 캐시는 쓰지 않는다. requestId는 API 계약 일관성을 위해 필수·형식 검증만 한다(질문·힌트·제출·포기는 STEP 08~10에서 requests 캐시 사용).
- 시작 시 `caseVersion` 고정, 비밀 버전 문서가 없으면 503(공개 게이트 우회 데이터 방어). 만료된 진행 세션은 시작 시 EXPIRED로 저장 후 새로 시작.
- 플레이 화면은 클라이언트에서 세션을 조회한다: 소유권 증명 수단이 브라우저의 익명 ID 토큰뿐이라 서버 렌더링 시점에는 사용자를 알 수 없다. 서버 페이지는 sessionId 형식만 검사(잘못되면 404). 로그인 정보가 없으면 새 익명 계정을 만들지 않고 "세션을 찾을 수 없습니다"(새 계정은 소유자가 아님).
- 새로고침 복구: 로그인 복원(localStorage) → 세션 재조회. 토큰 갱신으로는 다시 조회하지 않음(uid·세션 키 기준).
- 질문 기록 페이지네이션: 최신 20개를 먼저, "이전 질문 더 보기"로 커서(질문 문서 ID) 기반 과거 페이지. 앞에 붙일 때 스크롤 위치 유지. 세션당 질문 최대 40개라 2~3페이지.
- 상태별 CTA: 진행 중 = 입력창·힌트·제출(힌트·제출·질문 판정은 STEP 08~10까지 미연결 안내, 질문 입력은 전송되지 않으면 내용 유지), 질문 40회 소진 = 입력창 비활성 안내, 종료 4종 = 상태 문구 + "결과 보기"·"다른 사건". 상세 화면은 로그인 사용자의 진행 세션을 조회해 "이어하기"(질문 수 표시).
- 진행 중 사건이 비공개로 바뀌어도 이미 시작한 세션은 열람 가능(공개 정보만, `getCaseSummaryForSession`).
- 질문 기록 영역은 실제 스크롤이 생기므로 `tabIndex=0`(axe `scrollable-region-focusable`, 키보드 스크롤).
- 클라이언트 연결 끊김(새로고침 중 요청)은 499 + 경고 로그. INTERNAL 오류로 기록하지 않는다.

## ADR-020 질문 판정 엔진 — Accepted (2026-10-30)
- 동시성(불변조건 4·5): 예약 트랜잭션이 세션 `inFlight`(60초 lease)와 `requests/{requestId}` PENDING을 쓰고, 판정은 트랜잭션 밖에서 하며, 확정 트랜잭션이 lease가 여전히 이 요청의 것인지 확인한다. 세션 `version` 일치는 요구하지 않는다: 판정 중 힌트 공개처럼 무관한 쓰기가 version을 올려도 판정을 버리지 않기 위해서다.
- 멱등성: DONE이면 저장된 응답 반환(세션이 끝난 뒤에도). 같은 requestId에 다른 질문이면 400(내용 지문 비교). 질문 문서 ID를 requestId로 고정해 이중 저장을 차단. FAILED는 같은 requestId로 재시도 가능.
- 실패: 예약을 풀고 카운트하지 않는다(ADR-006). 해제도 실패하면 lease 만료로 복구. 판정 중 세션이 끝나면 카운트 없이 409.
- 클라이언트 연결 끊김: 판정을 취소하지 않고 끝까지 저장한다. 이미 비용을 낸 결과를 재시도가 그대로 받도록 하기 위해서다. 화면은 실패한 질문을 다시 보낼 때 같은 requestId를 쓴다.
- 비밀 격리(불변조건 9): 모델에 진상·힌트·루브릭을 보내지 않고, 모델 출력은 `{verdict, clueId}`만 받는다. 공개 문구는 서버 고정 문구(`VERDICT_MESSAGES`)다. `prompts/AI-JUDGE.md`의 `message`·`isKeyClue` 출력을 제거했다. 대가로 답변이 단조롭고 CLARIFY가 무엇이 모호한지 말해 주지 못한다. 문구를 모델에 맡기려면 출력 유출 필터를 먼저 설계해야 한다.
- 문구는 명제 기준(ADR-017): "돈을 내지 않았나요?"에 "아니요, 질문하신 내용은 사실이 아닙니다."
- 인젝션: 플레이어 입력은 사용자 메시지의 구분 태그 안에 이스케이프해 넣고, 지침은 입력을 데이터로 취급하도록 규정한다. 위 격리 덕분에 인젝션이 성공해도 판정이 틀릴 뿐 비밀은 나가지 않는다.
- 모델이 거부(refusal)하면 400 + 표현 변경 안내, 미차감. 그 외 판정 실패는 503, 미차감.
- 제공자 선택: `AI_PROVIDER` 기본 mock. anthropic은 키 필수, 운영 배포에서 mock은 기동 거부(가짜 판정 공개 방지).
- 호출 기록: 추적 ID·세션·모델·판정·토큰(입력/출력/캐시)·지연시간만 로그. 질문·사건 내용은 남기지 않는다. 금액 계산은 하지 않는다(가격표 중복 방지).
- 레이트 리밋·일일 비용 상한은 STEP 11(prompts/11). 그때까지 공개 환경에서 실제 제공자를 켜지 않는다.

## ADR-021 힌트 공개와 추리 노트 — Accepted (2026-10-30)
- 힌트 공개는 네트워크 호출이 없어 트랜잭션 하나로 끝낸다(lease 없음). 검사·레벨 증가·응답 저장이 한 트랜잭션이라 판정 진행 중에 공개해도 서로 유실되지 않는다(ADR-020의 version 비요구 근거).
- `level` 필수(API_SPEC 원안에 추가): `requestId`만으로는 여러 탭이 각자 요청하면 힌트가 의도보다 많이 공개된다. 서버의 현재 단계 + 1이 아니면 409이고, 화면은 409를 받으면 공개된 목록을 다시 받아 맞춘다.
- `GET /hints` 추가(API_SPEC 원안에 없음): 새로고침 복구용이며 공개된 단계만 돌려준다. 세션 조회에 넣지 않은 이유는 그 응답이 힌트 원문 없이 유지되어야 경계가 단순하기 때문이다.
- 공개 응답을 `requests` 문서에 캐시하므로 힌트 원문 사본이 세션 하위에 남는다. 이미 그 사용자에게 공개한 값이고 서버 전용 경로(Rules 전면 거부)다.
- 힌트는 세션에 고정된 `caseVersion`의 것을 쓴다. 공개 후 취소는 없고 점수에 영향이 없으므로(ADR-005) 확인 대화상자를 두지 않는다.
- 노트 저장은 세션 문서를 건드리지 않는다: 자동 저장이 판정·제출과 경합하거나 `version`을 올리거나 만료를 늦추면 안 된다. 따라서 노트만 쓰는 활동은 ADR-004의 "활동"이 아니다.
- 노트는 종료 후에도 읽고 쓸 수 있다(게임 상태와 무관한 개인 기록). 여러 탭은 마지막 저장 우선. 판정기 입력과 로그에 넣지 않는다.
- 자동 저장: 입력 멈춤 800ms 후·포커스 이탈 시 저장, 한 번에 하나만 전송, 페이지를 떠날 때 `keepalive`로 전송. 불러오기 실패 시 빈 내용으로 덮어쓰지 않도록 편집을 막는다.
- 바텀시트는 `shadcn add sheet`가 ADR-012로 수정한 `button.tsx` 덮어쓰기를 요구해 Base UI Dialog로 직접 작성했다.

## ADR-022 최종 추리 채점과 결과 — Accepted (2026-10-31)
- 흐름은 ADR-020과 같다(예약 → 호출 → 확정/해제). 질문과 제출은 세션의 `inFlight` 하나를 공유한다. 채점 lease 120초(시도당 45초 × 2 + 재시도 대기보다 길게). 시도 문서 ID는 requestId.
- 합산(불변조건 8): 모델은 `{criterionId, met, rationale}`만 반환하고 서버가 `computeScore`로 합산한다. 배점·필수 여부는 모델에 보내지 않는다(`prompts/AI-GRADER.md` 입력에서 제외).
- 항목이 빠지거나 모르는 ID·중복이 있으면 잘못된 출력(503, 미차감)이다. `computeScore`의 "결과 없는 항목은 미충족"을 그대로 쓰면 모델 오류로 플레이어가 제출 기회를 잃기 때문이다.
- 진행 중 비노출(불변조건 6): 채점 모델은 진상을 입력으로 받으므로 그 문장을 진행 중에 내보내지 않는다. 제출 응답은 점수·정답 여부·서버 고정 피드백·남은 횟수·상태만 담는다. 대가로 무엇이 부족한지 구체적으로 알려 주지 못한다. 근거와 기준 설명은 종료 후 `GET /result`로만 나간다.
- 포기: 진행 중인 AI 호출의 예약을 빼앗아 결과가 저장되지 않게 한다. 이미 비용을 낸 호출 결과는 버린다. 이미 끝난 세션의 새 포기 요청은 409.
- 결과: 종료 상태 4종에서만 응답하고 진행 중이면 403(소유자에게 존재를 숨길 이유가 없어 404와 구분). 진상은 세션에 고정된 버전을 쓴다. 화면은 클라이언트에서 불러오므로 서버 HTML·RSC payload에 진상이 없다. 답변은 `no-store`.
- 점수: 결과의 `score`는 시도별 최고점(ADR-016), 제출 응답의 `score`는 이번 시도 점수. 최고점이 80 이상이어도 필수 항목이 빠졌으면 오답이므로 화면은 상태와 함께 표시한다.
- 내 기록: `/history`. `GET /api/me/sessions` 응답에 `caseTitle`·`score`를 추가했다(이미 플레이어에게 알려 준 값만). 전역 메뉴에는 넣지 않는다(360px 헤더 포화).
- 다른 탭 동기화: 질문·힌트·제출·포기가 409를 받으면 세션을 다시 조회해 끝났을 때만 화면을 새로 불러온다. 입력 중인 내용을 불필요하게 잃지 않기 위해서다.
- 노트: 화면이 사라질 때(결과로 이동 등) 저장하지 않은 내용을 `keepalive`로 보낸다.
- 공용화: `AiError`(판정·채점), `acquireLeaseInTx`·`releaseLease`. `PreviewNotice`는 사용처가 없어져 삭제.

## ADR-023 레이트 리밋·AI 호출 상한·보안 헤더 — Accepted (2026-10-31)
- 레이트 리밋: ADR-007대로 Firestore 고정 윈도우 카운터(`rateLimits`). 변경 API만 사용자별 분당 한도를 건다. 읽기 API까지 걸면 읽기마다 쓰기가 하나 늘어난다. 윈도우 경계에서 잠깐 두 배까지 허용되지만 AI 비용은 아래 하루 상한이 막는다.
- 하루 AI 상한: 금액이 아니라 호출 수로 센다(ADR-007). 가격표 없이 원자적으로 막을 수 있고, 호출당 토큰이 `max_tokens`로 제한되어 최악 비용을 계산할 수 있기 때문이다. 판정·채점은 단가가 달라 따로 센다. 기본 전역 상한의 하루 최악 비용 추정: 판정 2000회 약 $3, 채점 200회 약 $9.4(ADR-008 가격, 판정 입력 1만·출력 1,024토큰, 채점 입력 3천·출력 4,096토큰 가정). SDK 재시도(1회)까지 모두 일어나면 그 두 배다. 추정값이며 실측은 STEP 12에서 한다.
- 소비 시점: 예약 후 호출 직전. 저장된 응답 재전송과 예약에 실패한 요청은 호출이 없어 세지 않는다. 타임아웃·잘못된 출력은 비용이 났을 수 있어 그대로 두고, API가 오류 응답을 돌려준 호출(잘못된 키, 429·5xx)은 과금되지 않으므로 되돌린다: 키 오류나 장애가 그날 예산을 태워 복구 후에도 서비스가 멈추는 것을 막기 위해서다. 사용자별·전역 카운터는 한 트랜잭션에서 함께 늘려 어느 쪽이 막히면 둘 다 늘지 않는다.
- 저장소 오류·손상된 카운터·잘못된 상한 설정은 요청 실패로 처리한다(fail-closed). 상한을 확인할 수 없으면 AI를 호출하지 않는다.
- 응답: 사용자별 한도는 429, 전역 상한은 503(플레이어 잘못이 아니므로). 윈도우는 UTC 기준이라 하루 상한은 한국 시간 09:00에 초기화되며, 안내 문구도 그렇게 말한다. 전역 사용량이 80%에 처음 닿으면 `[budget]` 경고 로그를 남긴다. 실제 알림 연결은 운영 환경이 필요해 STEP 12 범위다.
- 익명 계정 대량 생성은 사용자별 한도를 우회한다. 전역 상한이 비용은 막지만 그날 AI 기능이 멈출 수 있다. 근본 대책인 App Check는 실제 Firebase 프로젝트가 필요해 STEP 12로 미룬다.
- 전역 카운터 문서는 쓰기가 몰리면(대략 초당 1회 이상 지속) 경합한다. 베타 규모에서는 허용하고 트래픽이 늘면 샤딩한다. 재시도까지 실패하면 503과 재시도 안내로 끝나며 횟수는 차감되지 않는다.
- 로그: 예상 밖 오류의 메시지는 기본적으로 버린다. 사건 내용·플레이어 입력은 형식으로 걸러 낼 수 없기 때문이다. 오류 이름과 호출 위치, 인프라 오류(code 있음)의 메시지, 스키마 오류의 필드 경로만 남기고 키·토큰·이메일 형식을 지운다(`describeError`, `redact`). 대가로 일반 예외의 원인 문구는 로그에서 볼 수 없다.
- 노트 자동 저장: 왕복마다 이어 저장하던 방식은 계속 입력하면 분당 한도를 넘었다. 입력이 멈춘 뒤에만 저장하고, 429면 `Retry-After` 뒤 스스로 다시 저장한다. 질문 등의 429는 안내 문구만 보여 주고 대기 시간을 화면에 표시하지는 않는다.
- 보안 헤더: `frame-ancestors 'none'` 등을 전 경로에 적용하고 `x-powered-by`를 끈다. CSP `script-src`는 넣지 않는다: Next.js 인라인 스크립트에 nonce가 필요한데 nonce는 요청마다 달라 정적 셸(PPR)과 함께 쓸 수 없다. 사용자 입력은 React 이스케이프로만 출력하고 `dangerouslySetInnerHTML`에 넣지 않는다.
- 의존성 감사: `@grpc/grpc-js` 1.9.16(high 1, low 1)은 `firebase`의 Firestore 경로로만 설치되고 앱은 `firebase/auth`만 쓰므로 실행되지 않는다. 서버는 패치된 1.14.7을 쓴다. 강제 교체하지 않고 `firebase` 갱신 때 함께 해소한다.

## ADR-024 출시 준비 — Accepted (2026-10-31)
- 출시 절차와 체크리스트는 `docs/RELEASE.md`에 둔다. 코드로 강제할 수 있는 것은 `pnpm release:check`(환경·승인 사건 수)와 `pnpm smoke:deploy`(배포 후 공개 경로)로 강제한다.
- 실제 프로젝트 시드: `pnpm cases:seed --confirm-project=<ID>`. 값이 `FIREBASE_PROJECT_ID`와 같아야 하고 에뮬레이터 설정과 함께 쓸 수 없다. 프로젝트를 잘못 지정한 셸에서 실행되는 사고를 막기 위해서다. APPROVED 게이트는 그대로다.
- dev/prod 분리: Firebase 프로젝트를 나누고(`<이름>-dev`, `<이름>-prod`), Vercel Preview에는 dev, Production에는 prod 값만 넣는다. 서버·클라이언트 프로젝트 ID가 다르면 `release:check`가 실패한다.
- App Check: 코드만 넣고 기본 꺼짐. 실제 프로젝트와 reCAPTCHA 키가 있어야 켤 수 있고, 등록 전에 강제하면 모든 API가 403이 되므로 등록 확인 후 켠다. 익명 계정 생성 자체의 보호는 Firebase 콘솔의 Auth 강제 설정이 맡는다. 실제 연동은 미검증이다. reCAPTCHA v3 SDK는 키가 있을 때만 동적으로 불러온다.
- 베타 피드백: 외부 폼 대신 앱 안에서 받아 세션·사건 버전을 함께 저장한다. PRD 지표(판정 오류 제보율)를 세션과 연결해 볼 수 있고 외부 서비스가 필요 없다. 관리 화면은 만들지 않고 Firestore 콘솔에서 읽는다. 자유 입력이라 개인정보가 들어올 수 있어 입력창에 안내하고, 로그에 남기지 않으며, 베타 종료 후 삭제 여부를 사람이 정한다.
- 배포 설정 파일(vercel.ts 등)은 두지 않는다. Next.js 기본 감지로 충분하고 Node 버전은 `engines`로 고정된다. 채점 lease(120초)는 기본 함수 제한(300초)보다 짧다.

## ADR-025 원작 형식에 맞춘 규칙 — Accepted (2026-10-31)
- 사용자가 따라 하려는 원작의 사건 상태값(`questionCap 35`, `targetQuestions 15`, `hintEvery 10`, `hintsTotal 3`, `earlyHintCost 10`, `keyword_count`)을 보여 주며 규칙을 맞추도록 요청했다. 공개 문서가 아니라 상태값으로 뜻을 추정한 부분이 있어 아래처럼 정했다.
- 질문 상한 35개(이전 40개). 목표 15개는 화면 표시만 하고 제한·점수에 쓰지 않는다.
- 힌트는 질문 10·20·30개째에 무료로 자동 공개한다. 판정 확정 트랜잭션에서 `hintLevel`을 함께 올리므로 질문 수와 어긋나지 않고, 실패한 판정은 질문 수처럼 반영되지 않는다. 응답에는 단계만 담고 원문은 기존처럼 `GET /hints`로 받는다.
- 힌트를 먼저 직접 열 수 있고, 연 횟수(`earlyHintCount`)마다 최종 점수에서 10점을 깎는다(ADR-005의 "힌트는 점수에 영향 없음"을 대체). 원작의 TP 재화는 두지 않고 기존 100점 점수에 반영한다.
- 감점은 표시 점수에만 쓴다. 정답 판정은 감점 전 점수로 하므로(불변조건 8의 서버 합산 유지) 힌트를 봤다고 맞힌 답이 오답이 되지 않는다.
- 먼저 열기는 버튼에 감점을 표시하고 확인 대화상자는 두지 않는다.
- `keywordCount`는 루브릭 필수 항목 수에서 시드 때 계산해 공개 사건 문서에 저장한다. 개수만 공개하며 키워드 내용은 비공개다(불변조건 1).
- 제출 3회는 유지한다. 원작의 최종 답변 횟수를 상태값만으로 확정할 수 없어서다.

## ADR-026 부정 의문문 판정 — Accepted (2026-10-31)
- 실제 회귀 첫 실행에서 판정 111/120, 채점 24/24였다. 틀린 9개 중 8개가 "~아닌가요?" 같은 부정 의문문이었다.
- 조치: 지침에 부정 의문문의 양방향 예시를 넣고, 모델이 질문을 부정 표현까지 살린 평서문(`proposition`)으로 먼저 쓴 뒤 판정하게 했다. `proposition`은 어댑터에서 버리며 저장·응답·로그에 넘기지 않는다(불변조건 9). 판정 effort는 low에서 medium으로 올렸다.
- 회귀 문항 2개는 대상이 모호해 고쳤다("친구가" → "창식의 친구가", "창식의 친구는" → "창식의 40년 친구는"). 친구가 여럿일 수 있어 CLARIFY·UNKNOWN도 합리적인 답이었기 때문이며, 판정 기대값은 바꾸지 않았다.
- 결과(2회 실행, 240문항): 판정 235/240(서로 다른 문항 3개에서 5회 실패), 채점은 첫 실행 24/24 후 미재실행(채점 코드 변경 없음). 남은 오류는 "화해 때문에 멈춘 것은 아닌가요?", "차 안에 숨은 사람은 없었나요?"(둘 다 2회 재현)와 "그 글자가 어떤 사람의 별명인가요?"(1회). 앞의 둘은 "혹시 ~인가요?"로도 읽히는 표현이다. 이 문항들은 숨기지 않고 실패로 남겨 두었다.

## ADR-027 첫 배포에서 드러난 환경 문제 — Accepted (2026-10-31)
- `firebase-admin` 14.5가 쓰는 `jwks-rsa` 4는 ESM 전용 `jose` 6을 `require`한다. Vercel 실행 환경에서 `ERR_REQUIRE_ESM`으로 모든 인증 API가 500이 되었다. 로컬 Node 24는 `require(esm)`을 허용해 테스트로 드러나지 않았고, `--no-experimental-require-module`로 재현했다. Vercel에서 왜 허용되지 않는지는 확인하지 못했다.
- 조치: `pnpm.overrides`로 `jwks-rsa`를 3.2.2(CommonJS `jose` 4)로 고정했다. `firebase-admin`이 선언한 범위(^4.0.1) 밖이므로 `firebase-admin`을 올릴 때 이 고정을 다시 검토한다.
- E2E: `next start`가 `.env.production.local`을 읽어 `APP_ENV=production`으로 기동이 거부되었다. 운영 값이 섞이지 않도록 E2E 환경에서 해당 값을 비운다. 서버 안전장치가 거부해 실제 호출은 없었다.
- TTL: `rateLimits.expiresAt` TTL 설정은 프로젝트 결제가 꺼져 있어 403으로 실패했다. 규칙과 인덱스만 배포했다. 같은 날 사용자가 Blaze로 전환한 뒤 TTL을 배포했다.

## ADR-028 사건 이미지 — Accepted (2026-10-31)
- 사용자가 준 이미지 6장을 `public/case-images/{caseId}.jpg`로 저장소에 넣고 카드·상세·플레이 화면에 표시한다. `thumbnailUrl`은 외부 URL 대신 이 경로 형식만 허용한다. 공개 파일이므로 진상을 드러내는 그림을 넣지 않는다. 그림은 도입문이 보여 주는 내용을 꾸미는 용도라 `alt=""`로 둔다.
- 스크린샷 가장자리의 흰 줄을 없애려고 왼쪽 일부(최대 10px)를 잘랐다.
- 2026-11-01: 사용자가 사건 내용과 맞지 않던 `snoring-passenger`(얼굴까지 담요로 덮음), `letter-on-floor`(문 밖에서 안쪽을 보며 글자가 '문'으로 읽힘) 이미지를 교체했다. `letter-on-floor`는 PNG 내용이라 확장자에 맞게 JPEG로 변환했다.
- 시드 순서: 이전 코드는 이 경로 형식을 거부하므로 코드를 먼저 배포하고 시드한다.
- `quiet-upstairs` 도입문의 "다세대 주택 904호"는 다세대 주택이 법적으로 4층 이하라 사실에 맞지 않아 승인 후 "아파트 904호"로 고쳤다. 사용자에게 알렸다.

## ADR-029 판정 답변에 명제 표시 — Accepted (2026-11-01)
- "차 안에 숨은 사람은 없었나요?"에 고정 문구 "아니요, 질문하신 내용은 사실이 아닙니다"로 답하면 어느 쪽을 부정하는지 알 수 없다. YES/NO 답변에 모델이 읽은 평서문을 함께 보여 준다: "아니요, 사실이 아닙니다: 차 안에 숨은 사람이 있었다." ADR-020의 "모델 문장을 내보내지 않는다"를 이 범위에서 대체한다.
- 유출 방지(불변조건 9): `safeStatement`가 플레이어 질문에 있던 글자와 어미·조사·부정 표현 글자만 통과시킨다. 이름이나 사실이 새로 들어가면 버리고 고정 문구로 답한다. YES/NO가 아닌 판정에는 쓰지 않는다. 글자 단위 검사라 허용 글자만으로 만든 짧은 말까지 막지는 못하지만, 그 말은 플레이어가 쓴 글자나 조사 수준이다.
- 대가: 모델이 질문에 없는 낱말로 바꿔 쓰면 고정 문구로 돌아가므로 표시 비율은 실측이 필요하다. 저장된 응답은 다시 만들지 않으므로 이전 질문 기록의 문구는 그대로다.
- 실측(사건 6개, 판정 YES/NO 89건): 평서문 84건 표시, 5건은 질문에 없는 글자가 있어 고정 문구로 처리.
- 판정 자체가 틀린 경우를 고치는 것은 아니다. 다만 모델이 "숨은 사람이 있었다"로 읽고 NO라고 한 경우처럼, 읽은 뜻이 드러나면 플레이어가 오해하지 않는다.

## ADR-030 App Check 제공업체 변경 — Accepted (2026-11-01)
- Firebase 콘솔에서 reCAPTCHA 클래식(v3) 등록이 지원 중단되어 Fraud Defense(옛 reCAPTCHA Enterprise)로 등록했다. 클라이언트를 `ReCaptchaEnterpriseProvider`로 바꾼다(ADR-024의 reCAPTCHA v3를 대체). 서버의 토큰 검증은 제공업체와 무관해 그대로다.
- 사고 기록: v3 제공업체로 코드를 둔 채 `APP_CHECK_ENFORCE=true`가 배포되어, 토큰 교환이 "App not registered"(400)로 실패하고 게임 API가 모두 403이 됐다. 강제를 켜기 전에 실제 브라우저에서 토큰 발급을 확인해야 한다(`docs/RELEASE.md`).
- 콘솔의 App Check "적용"은 쓰지 않는다. 이 앱은 로그인 후에 App Check를 불러오므로 Authentication에 적용하면 익명 로그인이 막힐 수 있고, Firestore는 서버가 Admin SDK로 접근한다. 보호는 서버의 `enforceAppCheck`가 맡는다.
- App Check가 reCAPTCHA 배지를 숨기므로 Google 안내에 따라 "This site is protected by reCAPTCHA." 문구를 하단에 표시한다. 플레이 화면은 뷰포트를 꽉 채워 페이지 스크롤이 생기므로 제외하고, 그 앞 단계인 사건 화면에서 보인다.

