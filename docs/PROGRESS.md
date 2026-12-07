# Progress

Current: **STEP 12 출시 준비 완료, 배포 전 — 사람 검수·사용자 승인 대기**. STEP 00 승인 완료(2026-10-30, ADR-001~007·009 Accepted, pnpm, 단계별 커밋).

| STEP | 상태 | 비고 |
|---|---|---|
| 00 분석·계획 | 완료·승인 | CLAUDE.md, DECISIONS(ADR-001~009) |
| 01 환경 초기화 | 완료·승인 | |
| 02 디자인 시스템·반응형 셸 | 완료·승인 | |
| 03 Firebase·익명 인증 | 완료·승인 | |
| 04 데이터 모델·보안 규칙 | 완료·승인 | |
| 05 사건 파이프라인 | 완료·승인 | 사건 1개 DRAFT, 검토 보류(사용자 결정) |
| 06 공개 사건 화면 | 완료·승인 | |
| 07 게임 세션 | 완료·승인 | |
| 08 질문 판정 | 완료·승인 | mock 기준 검증. 실제 Claude API 호출 미실행 |
| 09 힌트·노트 | 완료·승인 | |
| 10 채점·결과 | 완료·승인 | mock 기준 검증. 실제 Claude API 호출 미실행 |
| 11 보안·QA | 완료·승인 | P0/P1 미해결 0(mock·에뮬레이터 기준). 실제 Claude API 호출 미실행 |
| 12 배포·베타 | 코드 준비 완료, **배포 미실행** | 초안 6/6, 승인 0/6으로 출시 차단. 실제 호출·배포 미승인 |

## STEP 00 결과 (2026-10-30)

### 저장소 상태
- 원본 패키지(`~/Downloads/migung-claude-mvp`)는 Git 저장소가 아니었음 → `~/Desktop/git/migung`으로 복사(.DS_Store 제외) 후 `git init -b main` 수행(커밋 없음, 원격 없음).
- 내용: 문서/프롬프트 패키지만 존재. 앱 코드·package.json 없음.
  - `docs/` 8개, `prompts/` 00~12 + AI-JUDGE/AI-GRADER/CASE-GENERATOR/CASE-REVIEWER
  - `content/examples/case-001-draft.json` (DRAFT, 배포 금지, facts 3개·QA 4개·루브릭 없음)
  - `tests/question-regression-example.json` (회귀 질문 3개)
  - `.DS_Store` (gitignore 대상)
- 로컬 도구: Node v20.19.5, npm 10.8.2, pnpm 10.33.4, firebase-tools 15.29.0, OpenJDK 17.0.19.

### 문서 간 공백·불일치 (DECISIONS.md에 제안으로 기록)
1. 3회 제출 실패 / 질문 40회 소진 시 상태와 진상 공개 정책 없음 → ADR-004
2. EXPIRED 조건 미정 → ADR-004
3. 힌트 사용의 감점 여부 미정 → ADR-005
4. 실패한 AI 호출의 질문 카운트 규칙 미정 → ADR-006
5. caseVersion 고정과 단일 caseSecrets 문서 충돌 → ADR-007
6. 노트 저장소·API 미정의 (STEP 09 필요) → ADR-007
7. Rules로 공개 읽기 허용 vs 서버 전용 → ADR-003
8. 질문 응답의 clueId 노출 → ADR-007

### 주요 위험
| 위험 | 영향 | 완화 |
|---|---|---|
| **콘텐츠 병목**: APPROVED 사건 6개+(각 QA 25+)는 사람 검수 필요 | 출시 일정 | STEP 05에서 파이프라인 먼저, 사건 제작은 병행 트랙. 개발/E2E는 테스트 전용 픽스처 사건 사용(공개 시드와 분리) |
| firebase-tools 최신 버전의 에뮬레이터는 JDK 21+ 요구 가능성 (로컬 JDK 17) | STEP 03/04 에뮬레이터 테스트 불가 | STEP 03 시작 시 확인, 필요 시 JDK 21 설치 요청 |
| AI 판정 비결정성·환각 | 게임 신뢰도 | facts 근거 강제, JSON+Zod 검증, temperature 0, 회귀 세트, 실패 시 카운트 미증가 |
| 프롬프트 인젝션으로 진상 유출 | P0 | 사용자 입력 구분 태그, 출력은 verdict+고정 템플릿 message 위주, 출력 내 비밀 문자열 필터, 적대적 테스트 |
| 동시 요청·재시도로 이중 과금/카운트 오염 | 비용·정합성 | requestId 캐시 + inFlight lease(예약→호출→확정) |
| AI 비용 폭주 | 비용 | 세션 40회 상한, uid/IP 레이트 리밋, 일일 전역 상한, 질문 200자 |
| 익명 계정 악용(대량 생성) | 비용 | App Check(STEP 11/12), 레이트 리밋 |
| Next.js 16 변경점(middleware→proxy, async params 등) | 구현 오류 | 공식 문서 기준 작성 |
| 앱 스캐폴드가 기존 문서와 충돌 | STEP 01 지연 | ADR-002 |

### 단계별 설계 개요
- 디렉터리(예정): `src/app`(라우트·Route Handlers), `src/components`, `src/lib/client`(Firebase client), `src/server/**`(`server-only`: admin, auth, repos, ai, session state machine), `src/shared`(Zod 스키마·공개 타입), `content/cases`, `scripts/`, `firestore.rules`, `tests/{unit,integration,e2e}`.
- 공개/비공개 타입을 별도 모듈로 분리하여, 공개 응답 직렬화는 공개 스키마 `parse()`를 통과한 객체만 반환(필드 화이트리스트).

## STEP 01 계획 (승인 시 진행)
**범위**: Next.js App Router + TS strict + Tailwind + shadcn/ui 초기화, `@/*` alias, ESLint + Prettier, Vitest + RTL + Playwright, 스크립트, `.env.example`, `.gitignore`, README 병합, 버전 고정.

**변경/생성 파일(예정)**: `package.json`, `pnpm-lock.yaml`, `.nvmrc`, `tsconfig.json`, `next.config.ts`, `postcss.config.mjs`, `eslint.config.mjs`, `.prettierrc`, `.prettierignore`, `components.json`, `src/app/{layout,page}.tsx`, `src/app/globals.css`, `src/lib/utils.ts`, `vitest.config.ts`, `vitest.setup.ts`, `playwright.config.ts`, `tests/unit/smoke.test.tsx`, `tests/e2e/smoke.spec.ts`, `.env.example`, `.gitignore`, `README.md`(병합), `docs/PROGRESS.md`, `docs/DECISIONS.md`.

**스크립트**: `dev`, `build`, `start`, `lint`, `typecheck`(tsc --noEmit), `format`, `test`(vitest run), `test:e2e`(playwright), 이후 `test:integration`(에뮬레이터)은 STEP 03에서 추가.

**API/데이터 계약 변경**: 없음.

**검증 계획**: `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`, `pnpm test:e2e`(Chromium 설치 필요 — 브라우저 다운로드 발생), dev 서버 기동 후 HTTP 200 확인, `git status`로 `.env*` 미추적 확인 및 간단 비밀 패턴 grep.

**위험**: 네트워크로 npm 패키지/Playwright 브라우저 다운로드 필요(무료). 커밋은 사용자 요청 시에만.

## STEP 01 결과 (2026-10-30)
설치(정확한 버전 고정): next 16.4.3, react 19.3.0, typescript 5.9.3, tailwindcss 4.3.3, shadcn 4.23.0(base-nova), eslint 9.39.5, prettier 3.9.10, vitest 5.0.5, @testing-library/react 16.3.3, jsdom 30.1.3, @playwright/test 1.64.1. Node 24.22.2(ADR-001 개정).

| 검증 | 명령 | 결과 |
|---|---|---|
| lint | `pnpm lint` | 통과 |
| typecheck | `pnpm typecheck` | 통과 |
| format | `pnpm format:check` | 통과 |
| unit | `pnpm test` | 1/1 통과 |
| build | `pnpm build` | 통과 (`/` 정적) |
| dev | `pnpm dev` → `GET /` | 200, `lang="ko"`, title MIGUNG |
| e2e | `pnpm test:e2e` | 2/2 통과 (desktop·mobile Chromium, 가로 넘침 없음) |
| integration | — | 미실행(해당 없음, STEP 03에서 에뮬레이터와 함께 추가) |
| 비밀 | `git ls-files` + 패턴 검색 | `.env*`는 `.env.example`만 추적, 키 패턴 없음 |

남은 위험: ~~Firebase 에뮬레이터 JDK 21 요구 여부~~ → STEP 03에서 해결(Homebrew JDK 26 자동 탐색). Next 16 Cache Components와 인증 데이터 캐시 경계(ADR-010).

## STEP 02 결과 (2026-10-30)
- 토큰: `src/app/globals.css` (ADR-012). shadcn 추가: card, badge, skeleton, sonner, textarea, separator.
- 공통: SiteHeader/MainNav(aria-current), SkipLink, PageContainer, EmptyState, ErrorState(role=alert, 오류 원문 비노출), PreviewNotice, Toaster, `error.tsx`(retry), `not-found.tsx`, `/cases/loading.tsx`.
- 화면 골격: `/`, `/cases`, `/cases/[caseId]`, `/play/[sessionId]`(데스크톱 2패널 / 모바일 1컬럼 + 접이식 사건 패널 + 하단 고정 입력), `/result/[sessionId]`.
- 공유 상수: `src/shared/case.ts`(장르·난이도 라벨, 공개 요약 타입), `src/shared/game.ts`(판정 5종, 200자/40회/힌트 3/제출 3).
- **미리보기 데이터**: `src/features/preview/placeholder-data.ts` — 가짜 공개 필드만 포함. STEP 06~07에서 API로 교체 후 삭제해야 함.

| 검증 | 명령 | 결과 |
|---|---|---|
| lint / typecheck / format | `pnpm lint` · `pnpm typecheck` · `pnpm format:check` | 통과 |
| unit | `pnpm test` | 21/21 (팔레트 대비 11, 질문 입력 5, 내비 4, 홈 1) |
| build | `pnpm build` | 통과. 동적 3개 라우트 Partial Prerender |
| e2e | `pnpm test:e2e` | 49/49 — 6개 라우트 × 360/390/768/1024/1440 가로 넘침 없음(30), axe WCAG 2.2 AA 6개 라우트 × 390/1440 위반 0(12), 스킵 링크·카드 포커스(2), 플레이 2패널·모바일 입력 고정/기록 내부 스크롤(2), 이동 흐름 데스크톱+모바일 에뮬레이션(3) |
| 스크린리더 | — | 자동 검사(axe, 레이블·랜드마크·role=log)만 수행. VoiceOver/TalkBack 실사용 **미실행** |
| 실기기 모바일 키보드 | — | **미실행** (iOS Safari 키보드·safe-area는 STEP 11/12 수동 QA) |

수정한 결함(E2E로 발견): 모바일 플레이 화면 그리드 열이 긴 제목 폭만큼 늘어나 가로 넘침(→ `grid-cols-1`), 질문 기록 내부의 `sr-only` 절대 위치 요소가 문서 높이를 늘려 페이지 전체가 스크롤됨(→ 기록 컨테이너 `relative`).

## STEP 03 결과 (2026-10-30)
- 추가 패키지: firebase 13.1.0, firebase-admin 14.5.0, zod 4.6.7, server-only 0.0.1, firebase-tools 15.34.2(dev), @firebase/rules-unit-testing 6.0.0(dev).
- 서버: `src/server/env.ts`(Zod, 운영 배포에서 에뮬레이터 거부), `firebase-admin.ts`(named app 싱글턴), `auth/verify-request.ts`, `http/api-error.ts`·`http/route.ts`(`withApi`: 오류 형식·trace id·no-store), `GET /api/me`.
- 클라이언트: `src/lib/firebase/client-env.ts`·`client.ts`(auth만, localStorage 영속화, 에뮬레이터 연결), `AuthProvider`(복원·ensureSignedIn·재시도·authFetch), 헤더 `AuthMenu`(로그아웃 확인 대화상자), `StartCaseButton`(필요 시 익명 로그인 → 이동).
- Firebase: `firebase.json`, `.firebaserc`(demo-migung), `firestore.rules`(전면 거부), `firestore.indexes.json`.

| 검증 | 명령 | 결과 |
|---|---|---|
| lint / typecheck / format | | 통과 |
| unit | `pnpm test` | 53/53 (서버 env 7, 클라이언트 env 3, Bearer 파싱·토큰 검증 15, API 오류 형식 4, 재시도 3, 기존 21) |
| integration | `pnpm test:integration` | 81/81 — 정상 익명 토큰 200, 누락/형식 오류/타 프로젝트 aud·iss 변조/만료/빈 sub 401, 서명 미검증 대조군, Rules 10개 경로 × 3개 사용자 문맥 × 읽기·쓰기·목록 전부 거부, Admin SDK 접근 허용 |
| e2e | `pnpm test:e2e` | 55/55, 2회 연속 통과 — 시작 시 익명 로그인, 새로고침 유지, 로그아웃 확인·해제, 네트워크 차단 시 오류+재시도 성공, 토큰 없는/위조 API 401, 360px 로그인 헤더 넘침 없음 + 기존 49 |
| 번들 | `pnpm check:bundle` | 18개 파일 금지 항목 없음 |
| server-only 경계 | 임시 클라이언트 페이지에서 `@/server/env` import 후 빌드 | 빌드 실패(의도대로) 확인 후 임시 파일 삭제 |
| 실제 Firebase 프로젝트 | — | **미실행** (프로젝트·자격 증명 없음. 실서명 검증 포함 STEP 12 스모크) |

발견·수정: (1) Java 감지 스크립트가 stdout만 읽어 JDK를 못 찾던 문제, (2) 부하 시 로그아웃 직후 새로고침하면 로그인이 복원되던 IndexedDB 영속화 경쟁(→ localStorage), (3) 플레이 화면 E2E가 스트리밍 중 숨겨진 사본·하이드레이션 전 입력에 취약하던 문제(→ role 쿼리 + 하이드레이션 대기).
남은 위험: ESLint 9.39가 deprecated 표시(eslint-config-next 16.4 호환 확인 후 10으로 올릴지 별도 판단). 로그인 후 헤더 버튼이 보이기까지 짧은 지연(상태 복원 전 비표시).

## STEP 04 결과 (2026-10-30)
- 공개 스키마: `src/shared/ids.ts`, `case.ts`(PublicCaseSummary, 필터), `game.ts`(판정·세션 상태·입력·공개 세션/질문 뷰, 상수).
- 서버 스키마: `src/server/schemas/case-docs.ts`(CaseDoc, CaseSecret: 힌트 3·루브릭 100·ID 중복·clueId 참조 검사), `session-docs.ts`(User, GameSession+version, Question, Attempt, Note, Request).
- 도메인: `src/domain/session-machine.ts`, `scoring.ts`, `content-status.ts`, `result.ts`.
- 저장소: `src/server/repos/cases-repo.ts`(공개 목록/상세, 비밀 버전 조회, 공개 게이트), `sessions-repo.ts`(소유 세션 조회·목록, 트랜잭션 갱신, 공개 뷰), `firestore-utils.ts`.
- `firestore.indexes.json` 6개 복합 인덱스. Rules는 STEP 03의 전면 거부 유지(변경 없음).
- 테스트 전용 가짜 사건 `tests/fixtures/cases.ts`(시드 대상 아님).

| 검증 | 명령 | 결과 |
|---|---|---|
| lint / typecheck / format | | 통과 |
| unit | `pnpm test` | 110/110 (+57: 상태 전이 표 25조합·질문/힌트/제출/포기/만료, 채점 5, 검수 상태 10, 스키마·ID·입력 검증) |
| integration | `pnpm test:integration` | 99/99 (+18 저장소: 공개 목록 정렬·필터·손상 문서 건너뜀, 미공개/없음/경로 조작 ID 동일 처리, 비공개 필드 비노출, 비밀 버전 조회, 공개 게이트(DRAFT 거부·APPROVED 허용·비밀 없음·손상 문서), 타인/없음/잘못된 세션 404, 본인 목록, 만료 반영, 공개 뷰 내부 필드 제외, 동시 트랜잭션 3건 유실 없음, 스키마 위반 쓰기 차단, 옵셔널 필드 제거) + Rules 81 |
| e2e | `pnpm test:e2e` | 55/55 (UI 변경 없음, 회귀 확인) |
| 번들 | `pnpm check:bundle` | 통과. 서버 전용 고유 문자열 탐지 규칙 추가, 대조 파일로 탐지 동작 확인 |
| 복합 인덱스 강제 | — | **미실행**(에뮬레이터는 인덱스 미강제. STEP 12 실프로젝트에서 확인) |

남은 위험: 진행 세션 유일성(STEP 07), 손상된 공개 사건은 목록에서 조용히 빠지므로 운영 로그 알림 필요(STEP 11).

## STEP 05 결과 (2026-10-30)
- 코드: `src/server/content/case-file.ts`(사건·회귀 파일 스키마, 저장 문서 변환), `validate-case.ts`, `seed-cases.ts`; CLI `scripts/cases/{validate,seed,new,load}.ts`; 템플릿 `content/templates/*`; `content/README.md`.
- 콘텐츠: `content/cases/paid-but-took-nothing.json`「계산만 하고 간 손님」(일상·쉬움·15분, 사실 22, 질문 예제 41: YES 19/NO 15/CLARIFY 3/UNKNOWN 2/IRRELEVANT 2, 단서 6, 루브릭 R1 45·R2 40 필수 + 8 + 7), 회귀 8그룹 23문항(변형 15), 검토 보고서 `content/reviews/paid-but-took-nothing.md`. **DRAFT** — 사용자 요청으로 Claude API 없이 작성, 자체 검토 1차 REVISE(달력 모순·루브릭 배점 등 7건) → 수정 → 재검토 PASS. 독립 검토 아님.
- 예시 `content/examples/case-001-draft.json`은 변경 없음(DRAFT, 검증 실패·시드 차단 테스트).

| 검증 | 명령 | 결과 |
|---|---|---|
| lint / typecheck / format | | 통과 |
| unit | `pnpm test` | 130/130 (+20 검증기: 디스크 사건 파일 오류 0·APPROVED 아님, 예시 차단, 승인 기록 필수, 열린 이슈 차단, 파일명 불일치, 25+ 질문, 힌트·루브릭, 누락 필드, 사실 참조, 판정 충돌, 힌트=정답, 회귀 필수·부정형 반전·질문 예제 일치·10+ 변형·사실 참조, 정규화) |
| integration | `pnpm test:integration` | 105/105 (+6 시드: DRAFT 미기록, 예시 차단, APPROVED 공개·공개/비밀 분리·멱등, 같은 버전 내용 변경 차단, 버전 증가 시 이전 버전 보존·역행 차단, APPROVED 해제 시 비공개·데이터 보존) |
| CLI | `cases:validate` / `cases:seed`(에뮬레이터 2회) / `cases:new` | 검증 통과, 에뮬레이터 없을 때 거부, DRAFT 건너뜀(멱등), 템플릿 생성·덮어쓰기 거부·잘못된 ID 거부 |
| e2e / 번들 | | 55/55, 통과(회귀) |
| AI 판정 회귀 실측 | — | **미실행**(판정 엔진 STEP 08) |

발견·수정: Zod superRefine이 기본 검증 실패 시 실행되지 않아 오류 일부가 숨던 문제(→ 검증기 독립 검사), tsx CJS 변환에서 top-level await 실패(→ main 함수).
남은 위험: 출시 목표 6개 이상 APPROVED 사건(현재 0). 작성자=검토자인 자체 검토의 한계.

## STEP 06 결과 (2026-10-30)
- 공개 API: `GET /api/cases`(필터·정렬·400), `GET /api/cases/:caseId`(통일 404). `src/shared/case.ts`에 정렬 옵션, `parseCaseListQuery`, `sortCases` 추가. 저장소 목록에 정렬 적용.
- 화면: `/cases`가 Firestore 공개 사건을 조회(미리보기 데이터 제거). 장르·난이도·정렬 링크 필터(`src/components/case/case-filters.tsx`), 사건 수, 빈 결과/잘못된 필터 상태와 초기화, 로딩 스켈레톤. `/cases/[caseId]`가 공개 사건 조회, 제목·설명 메타데이터, 미공개=없음 404. 카드 제목 h2.
- 수정: Admin Firestore `settings()` 중복 호출 500(모듈 사본), Cache Components 사전 렌더링 중 Firestore 난수 사용 경고(→ `connection()`).
- E2E 데이터: Playwright globalSetup이 에뮬레이터에 테스트 전용 사건 시드. 기존 E2E의 미리보기 사건 경로를 시드 사건으로 교체.
- 「계산만 하고 간 손님」은 사용자 결정으로 검토 보류, DRAFT 유지.

| 검증 | 명령 | 결과 |
|---|---|---|
| lint / typecheck / format | | 통과 |
| unit | `pnpm test` | 143/143 (+13: 쿼리 파싱 — 허용 값·빈 값·무관 키·알 수 없는 값·반복 키, 정렬 3종·안정성·불변, 필터 링크 생성) |
| integration | `pnpm test:integration` | 113/113 (+8: 목록 공개 필드 화이트리스트·비밀/미공개 비노출·no-store, 필터·정렬, 잘못된 쿼리 400 ×3, 상세 비밀 비노출, 미공개/없음/경로 조작 동일 404, Firestore 모듈 사본 재초기화) |
| e2e | `pnpm test:e2e` | 69/69, 2회 연속 통과 (+14: 추천순 목록·미공개 제외, 장르 필터 URL·aria-current(데스크톱+모바일), 정렬 전환 시 필터 유지, 빈 결과 초기화, 잘못된 필터, 상세 공개 필드·제목, 미공개 상세 404, `/cases`·상세·미공개 상세·`/api/cases` 원문 HTML/JSON에 비밀 표식·미공개 제목 없음, API 상세·400) + 반응형 5너비·axe·키보드 회귀 |
| 번들 | `pnpm check:bundle` | 통과(E2E webServer에서 실행) |
| 실제 Firestore 인덱스 | — | **미실행**(STEP 12) |

남은 위험: 이어하기 CTA는 STEP 07. 공개 사건이 100건을 넘으면 목록이 잘림(페이지네이션 없음). 목록은 캐시 없이 요청마다 Firestore 조회.

## STEP 07 결과 (2026-10-30)
- API: `POST /api/sessions`(시작/이어하기), `GET /api/sessions/:id`, `GET /api/sessions/:id/questions`(커서 페이지), `GET /api/me/sessions`, `GET /api/me/sessions/active?caseId=`. JSON 본문 검증 헬퍼(`readJsonBody`, 16KB).
- 저장소: `startOrResumeSession`(포인터 트랜잭션), `getActiveSession`, `listSessionQuestions`, `toPublicQuestion`(clueId → isKeyClue), `getCaseSummaryForSession`. 스키마 `ActiveSessionPointerSchema`, 공개 응답 스키마(`StartSessionResponse`, `SessionView`, `QuestionPage` 등).
- 화면: 상세 `CaseActions`(시작/이어하기, 진행 질문 수), `/play/[sessionId]`를 실제 세션으로 교체(`PlayLoader` 로딩·없음·오류·재시도, `PlayScreen` 상태 막대·이전 질문 불러오기·핵심 단서 표시·종료 상태 CTA `SessionEnded`). 미리보기 데이터(`placeholder-data.ts`)와 `StartCaseButton` 삭제. 결과 화면은 STEP 10까지 미리보기 유지.
- 입력창: 전송 처리기가 false를 반환하면 입력 유지(STEP 07은 판정 미연결 안내).
- 인덱스: (userId, caseId, status) 제거.

| 검증 | 명령 | 결과 |
|---|---|---|
| lint / typecheck / format | | 통과 |
| unit | `pnpm test` | 145/145 (+2: 입력 유지, 연결 끊긴 요청 499) |
| integration | `pnpm test:integration` | 148/148 (+35 세션 API: 생성·버전 고정·사용자 문서, 이어하기 200, 동시 5건 → 1세션, 사용자·사건별 분리, 종료 후 새 세션, 만료 저장 후 새 세션, 미공개/없음 404·비밀 누락 503(세션 미생성), 본문 오류 400 ×4, 토큰 필수, 조회 공개 필드만·비밀/clueId/userId/version 비노출·isKeyClue, 비공개 전환 후 열람, 타인/없음/잘못된 ID 404, 만료 반영, 페이지 순서·커서·limit·잘못된 커서/limit 400 ×5·소유자 전용, 진행 세션 조회·종료 후 null·caseId 400, 본인 목록 + Rules 포인터 경로 거부 3) |
| e2e | `pnpm test:e2e` | 76/76, 연속 통과 (+7: 시작→새로고침 복구→상세 이어하기 같은 세션(데스크톱+모바일), 다른 브라우저·다른 사용자 404, 잘못된 ID 404, 기록 최신순·이전 페이지·위치 유지·핵심 단서, 미연결 질문 입력 유지, 종료 세션 CTA·새 세션 시작; 기존 플레이 레이아웃·반응형·axe를 실제 세션(질문 주입)으로 전환) |
| 번들 | `pnpm check:bundle` | 통과 |
| 실기기 iOS 키보드 | — | **미실행**(STEP 11/12 수동 QA) |

발견·수정: 기록이 실제로 스크롤되면서 axe `scrollable-region-focusable` 위반(→ tabIndex), 새로고침 중 끊긴 요청이 INTERNAL 500 로그로 남던 문제(→ 499 경고).
남은 위험: 익명 로그인은 브라우저 저장소에 묶여 있어 저장소 삭제·다른 기기에서는 세션을 이어 할 수 없음(계정 연결은 MVP 범위 밖). 질문 판정·힌트·제출은 STEP 08~10.

## STEP 08 결과 (2026-10-30)
- API: `POST /api/sessions/:id/questions`. 흐름은 예약(짧은 트랜잭션) → 판정(트랜잭션 밖) → 확정 또는 해제(별도 트랜잭션), 만료 lease는 다음 요청이 회수(ADR-020).
- 서버: `src/server/ai/{judge,judge-prompt,mock-judge,anthropic-judge,get-judge,regression}.ts`, `src/server/game/ask-question.ts`, `src/server/repos/question-requests-repo.ts`, `parseAiEnv`. 추가 패키지 @anthropic-ai/sdk 1.3.0.
- 화면: 플레이 입력 연결, 판정 중 표시(입력 유지·중복 전송 차단), 실패 시 입력 유지·같은 requestId로 재시도, 질문 수 갱신.
- 도구: `pnpm ai:regression <caseId> [--real]`. 기본은 mock, `--real`일 때만 실제 호출.

| 검증 | 명령 | 결과 |
|---|---|---|
| lint / typecheck / format | | 통과 |
| unit | `pnpm test` | 169/169 (+24: 프롬프트 비밀 제외·구분자 탈출 방지, 단서 검증, mock, 실제 SDK + 가짜 HTTP로 요청 형식·거부·잘못된 출력·500·429·401·타임아웃, 회귀 러너, AI 환경 설정, 입력창 판정 중 상태) |
| integration | `pnpm test:integration` | 185/185 (+37: 판정·저장·카운트, 비밀 비전달·비노출, requestId 재전송·동시 전송, 동시 다른 질문 409, 실패 6종 미차감·lease 해제, 재시도, 만료 lease 회수, lease 탈취, 판정 중 종료, 비밀 누락, 토큰·소유권·입력·200자·40회·종료 상태) |
| 변이 확인 | 확정 시 lease 검사·예약 시 진행 중 lease 거부·완료 캐시를 각각 제거 | 각각 1·2·3건 실패로 탐지, 복원 |
| e2e | `pnpm test:e2e` | 79/79 (+3, 미연결 안내 테스트 1건을 실제 판정 흐름으로 교체: 판정·카운트·새로고침 유지(데스크톱+모바일), 실패 시 입력 유지·같은 requestId 재시도, 응답에 비밀·clueId 없음) |
| 번들 | `pnpm check:bundle` | 통과(E2E webServer에서 실행). SDK·판정 프롬프트 탐지 규칙 추가 |
| 비밀 스캔 | 변경분 패턴 검색 | 키 패턴 없음 |
| mock 회귀 | `pnpm ai:regression paid-but-took-nothing` | 11/26. mock은 표현이 같을 때만 맞추므로 품질 지표가 아니며 실패가 정상 |
| **실제 Claude API 호출** | `pnpm ai:regression <caseId> --real` | **미실행**(비용 발생, 사용자 승인 필요) |

수용 기준 상태: 동의어·부정 질문의 **의미 판정 품질은 미검증**이다. 테스트는 러너가 뒤집히지 않은 부정 판정을 잡아내는지까지만 확인한다.
남은 위험: (1) 레이트 리밋·일일 비용 상한은 STEP 11 — 그 전에는 공개 환경에서 `AI_PROVIDER=anthropic`을 켜면 안 됨(세션 40회 상한만 있음). (2) 실제 모델의 구조화 출력·프롬프트 캐시 적중·지연시간 미확인. (3) 다른 탭에서 사건이 끝나면 새로고침 전까지 화면은 입력창을 유지하고 409 안내만 표시.

## STEP 09 결과 (2026-10-30)
- API: `POST·GET /api/sessions/:id/hints`, `GET·PUT /api/sessions/:id/notes`(ADR-021).
- 서버: `src/server/repos/{hints-repo,notes-repo}.ts`. 멱등 공용 함수(`requestRef`, `contentFingerprint`, `readOwnedSession`)를 `sessions-repo`로 이동, `caseSecretRef` 추가.
- 화면: `use-hints`·`use-note`·`hints-panel`·`note-panel`, `ui/sheet`(Base UI Dialog). 데스크톱은 사건 패널 아래, 모바일은 바텀시트. 상태는 하나를 공유하고 종료 세션에서도 공개한 힌트와 노트를 볼 수 있다.

| 검증 | 명령 | 결과 |
|---|---|---|
| lint / typecheck / format | | 통과 |
| unit | `pnpm test` | 175/175 (+6: 노트 복원, 불러오기 실패 시 편집 차단·재시도, 자동 저장 묶음, 저장 중첩 없음, 실패 시 내용 유지·재시도, 떠날 때 keepalive 저장) |
| integration | `pnpm test:integration` | 224/224 (+39: 1→2→3 순서, 건너뛰기·이미 공개한 단계 차단, 미공개 힌트 비노출, requestId 재전송·재사용 거부, 동시 전송(같은 요청·다른 탭), 판정 중 공개 유실 없음, 세션 고정 버전, 종료 상태 4종·만료, 비밀 누락, 토큰·타인 접근, 입력 오류, 노트 저장·복구·길이 제한·세션 미변경·타인 접근, 노트의 판정기 미전달·로그 미기록) |
| 변이 확인 | 단계 검사 제거 · GET에서 전체 힌트 반환 | 각각 4·2건 실패로 탐지, 복원 |
| e2e | `pnpm test:e2e` | 89/89 (+10, 힌트·노트 포함 87건 상태로 2회 연속 통과 후 시트 axe 2건 추가: 순서 공개·새로고침 복구, 뒤처진 탭 동기화, 실패 시 같은 requestId, 노트 자동 저장·복구, 떠나기 직전 입력 보존, 모바일 바텀시트(+1 모바일), 종료 세션, 열린 시트 axe·360px) |
| 화면 확인 | 임시 스크립트로 1280px·360px 캡처 | 패널·바텀시트 확인, 스크립트 삭제 |
| 번들 | `pnpm check:bundle` | 통과 |
| 실기기 모바일 키보드·VoiceOver/TalkBack | — | **미실행**(STEP 11/12 수동 QA) |
| 실제 Claude API 호출 | — | **미실행**(이 단계는 AI 호출 없음) |

남은 위험: (1) 떠날 때 저장은 keepalive에 의존한다. Chromium에서만 확인했고 iOS Safari 백그라운드 전환은 미확인. (2) 여러 탭에서 노트를 고치면 마지막 저장이 남고 충돌 안내는 없다. (3) 노트 저장에 레이트 리밋이 없다(STEP 11). (4) 360px에서 플레이 상단이 세 줄이라 키보드가 열리면 기록 영역이 좁다. 사이트 헤더의 "미궁" 줄바꿈은 이전 단계부터 있던 현상이다.

## STEP 10 결과 (2026-10-31)
- API: `POST /submit`, `POST /give-up`, `GET /result`, `GET /api/me/sessions`에 사건 제목·점수 추가(ADR-022).
- 서버: `src/server/ai/{ai-error,anthropic-client,grader,grader-prompt,mock-grader,anthropic-grader,get-grader}.ts`, `src/server/game/submit-answer.ts`, `src/server/repos/{lease,attempts-repo,result-repo}.ts`, `attemptFeedback`. 질문 판정도 공용 lease·`AiError`로 정리(동작 변경 없음).
- 화면: 제출 시트, 포기 확인, 결과 화면(미리보기 제거), `/history`(내 기록). `PreviewNotice` 삭제. 사건 목록에 기록 링크.
- STEP 08의 남은 위험 "다른 탭에서 사건이 끝나면 입력창 유지"를 해결: 409를 받으면 세션을 다시 확인해 종료 화면으로 전환한다.

| 검증 | 명령 | 결과 |
|---|---|---|
| lint / typecheck / format | | 통과 |
| unit | `pnpm test` | 196/196 (+21: 채점 출력 대조, 고정 피드백, 프롬프트 구분자·배점 비전달, mock, 실제 SDK + 가짜 HTTP로 요청 형식·거부·잘못된 출력·500·401·타임아웃) |
| integration | `pnpm test:integration` | 282/282 (+58: 합격선·필수 조건, 모델의 총점 주장 무시, 3회 실패·최고점, 종료 전 진상·기준·근거 비노출, 로그 비기록, 고정 버전, 재전송·재사용 거부·동시 전송, 질문과 예약 공유, 실패 6종 미차감, 항목 누락 미차감, 재시도, lease 회수·탈취, 채점 중 포기, 소유권·입력·종료 상태, 포기 멱등·동시, 결과 공개 조건, 기록 목록) |
| 변이 확인 | 결과의 종료 검사·채점 항목 대조·확정 시 lease 검사를 각각 제거 | 각각 2·2·1건 실패로 탐지, 복원 |
| e2e | `pnpm test:e2e` | 109/109, 2회 연속 통과 (+20: 오답→정답 결과·새로고침(데스크톱+모바일), 3회 실패, 실패 시 같은 requestId, 포기 확인·새 세션(데스크톱+모바일), 진행 중 결과 차단, 결과 HTML에 진상 없음, 타인 접근, 잘못된 ID, 뒤처진 탭 전환, 종료 직전 노트 저장, 내 기록 + 결과·기록 화면 반응형·axe) |
| 화면 확인 | 임시 스크립트로 1280px·360px 캡처 | 제출 시트·결과·기록 확인, 스크립트 삭제 |
| 번들 | `pnpm check:bundle` | 통과. 채점 프롬프트 탐지 규칙 추가 |
| **실제 Claude API 호출(판정·채점)** | — | **미실행**(비용 발생, 사용자 승인 필요) |

수용 기준 상태: 진상 차단·중복 제출·실패 시 미차감·결과 E2E는 mock 기준 충족. **채점의 의미 품질과 답안 속 인젝션 저항은 미검증**이다. 답안 예시 세트와 실호출 회귀 러너가 아직 없다(판정 러너만 있음).
남은 위험: (1) 레이트 리밋·일일 비용 상한은 STEP 11. 채점은 판정보다 비싼 모델을 쓴다. (2) 포기·실패로 진상을 본 뒤 같은 사건을 새 세션으로 다시 풀 수 있다(랭킹이 없어 허용). (3) 근거 문장은 모델 출력을 종료 후 그대로 보여 준다(진상이 이미 공개된 뒤라 비밀 유출은 아니지만 품질은 미확인). (4) 내 기록 전역 메뉴 없음: 360px 헤더가 꽉 차 사건 목록·결과 화면에서만 연결한다.

## STEP 11 결과 (2026-10-31)
- 레이트 리밋·상한(ADR-023): `src/server/repos/rate-limit-repo.ts`. 변경 API 6개에 사용자별 분당 한도(429, `Retry-After`), 실제 AI 호출에 하루 상한(사용자별 429, 전역 503, `AI_DAILY_JUDGE_LIMIT`·`AI_DAILY_GRADE_LIMIT`, 0이면 차단), 전역 80% 경고 로그, 과금되지 않은 실패 환불, `rateLimits` TTL 선언(`firestore.indexes.json`, 실제 반영은 배포 시).
- 로그: `src/server/http/redact.ts`. 예상 밖 오류의 메시지를 버리고 이름·호출 위치만 남긴다. 키·토큰·이메일 형식을 지운다.
- 보안 헤더: `next.config.ts`(`frame-ancestors`, nosniff, HSTS 등), `x-powered-by` 제거.
- 노트 자동 저장: 입력이 멈춘 뒤에만 저장하고 429면 대기 후 스스로 재시도한다. 이전에는 계속 입력하면 왕복마다 저장해 새 한도를 넘었다(코드 리뷰에서 발견). STEP 09 남은 위험 (3)도 해결.
- 회귀 도구: `pnpm ai:regression <caseId> --grader`(지시만 담은 답안, 진상 답안). 인젝션 질문 2개 추가. 거부는 인젝션 검사에서 안전한 결과로 센다.

| 검증 | 명령 | 결과 |
|---|---|---|
| lint / typecheck / format | | 통과 |
| unit | `pnpm test` | 230/230 (+34: 인젝션 구분자, 채점 회귀 러너, 로그 비기록, Retry-After, 상한 설정) |
| integration | `pnpm test:integration` | 372/372 (+90: 세션 API 10개 × 토큰·타인·없는 세션·위험한 ID, 변경 API별 429, 종료 4상태 × 변경 API, 진행 중 응답·로그의 비밀 표식, 카운터 경계·원자성·동시성·손상, AI 상한·환불·재전송 무과금, Rules 컬렉션 누락 검사) |
| e2e(빌드·번들 검사 포함) | `pnpm test:e2e` | 121/121, 2회 연속 (+12: 보안 헤더, 429·실제 상한 안내와 입력 유지, 연결 끊김, 세션 로드 재시도, 노트 저장 간격·자동 재시도, 제출 시트·포기 대화상자 axe·포커스) |
| 변이 확인 | 포기 리밋, 판정·채점 예산, 한도 비교, 환불, 로그 메시지를 각각 변경 | 각각 1·7·3·11·2·1건 실패로 탐지, 복원 |
| 번들 | `pnpm check:bundle` | 통과, 20개 파일 |
| mock 회귀 | `pnpm ai:regression paid-but-took-nothing [--grader]` | 판정 13/28(mock은 표현이 같을 때만 맞추므로 품질 지표가 아니며 실패가 정상), 채점 3/3 |
| 코드 리뷰 | `/code-review high` | 10건 지적, 8건 수정. 나머지: 전역 카운터 경합(ADR-023에 수용, 503으로 처리), 429 대기 시간 화면 미표시 |
| 의존성 감사 | `pnpm audit --prod` | high 1·low 1(`@grpc/grpc-js` 1.9.16, 앱에서 실행되지 않는 경로, ADR-023) |
| 성능(로컬 빌드·에뮬레이터, 390px, 참고값) | 임시 스크립트, 삭제함 | TTFB 2ms, LCP 24~60ms, CLS 최대 0.003, JS 전송 240~249KB, mock 질문 왕복 87ms. 실제 네트워크·기기 값이 아니다 |
| **실제 Claude API 호출(판정·채점)** | `pnpm ai:regression <caseId> --real [--grader]` | **미실행**(비용 발생, 사용자 승인 필요) |
| 실제 Firebase·Vercel, App Check, 알림 연결 | — | **미실행**(STEP 12) |
| 실기기 모바일 키보드·VoiceOver/TalkBack, iOS keepalive | — | **미실행**(사람이 수행, STEP 12) |

수용 기준 상태: 확인 가능한 범위에서 P0/P1 미해결 0. **판정·채점의 의미 품질과 인젝션 저항은 실제 모델로 검증하지 않았다.** 이번 테스트는 사용자 입력이 구분자를 벗어나지 못하고, 모델이 무엇을 답해도 비밀이 응답에 실리지 않음을 확인할 뿐이다.
남은 위험: (1) 익명 계정 대량 생성은 사용자별 한도를 우회한다. 비용은 전역 상한이 막지만 그날 AI 기능이 멈출 수 있다(App Check는 STEP 12). (2) 인증 없는 공개 API(`/api/cases`)에는 서버 레이트 리밋이 없다(STEP 12 플랫폼 방화벽 검토). (3) CSP `script-src` 없음(ADR-023). (4) 상한 비용은 추정값이며 실측 전이다. (5) 예상 밖 일반 예외는 로그에 원인 문구가 없어 호출 위치로 추적해야 한다. (6) 페이지를 떠나는 순간의 노트 저장이 429를 받으면 그 내용은 저장되지 않는다.

## STEP 12 결과 (2026-10-31) — 출시 준비, 배포 미실행
- 도구: `pnpm release:check`(운영 환경 변수·승인 사건 수, 값은 출력하지 않음), `pnpm smoke:deploy <url>`(배포 후 공개 경로), `pnpm cases:seed --confirm-project=<ID>`(실제 프로젝트 시드 게이트). 운영 가이드 `docs/RELEASE.md`, README 운영 절.
- 기능: 베타 피드백(`POST /api/sessions/:id/feedback`, "의견 보내기", `feedback` 컬렉션), App Check(기본 꺼짐, `APP_CHECK_ENFORCE`, ADR-024).

| 검증 | 명령 | 결과 |
|---|---|---|
| lint / typecheck / format | | 통과 |
| unit | `pnpm test` | 252/252 (+22: 운영 환경 점검 오류 10종·경고·값 비노출, 사건 수 차단, 시드 대상 게이트, App Check 분기) |
| integration | `pnpm test:integration` | 387/387 (+15: 피드백을 세션 API 전수 행렬에 추가, 저장 내용·종료 후 전송·재전송 1건·입력 거부, Rules 경로) |
| e2e(빌드·번들 검사 포함) | `pnpm test:e2e` | 126/126, 2회 연속 (+5: 피드백 전송·axe(데스크톱+모바일), 스모크 스크립트의 통과·사건 부족·보호 없는 서버 실패) |
| 변이 확인 | 피드백 리밋, 시드 확인, App Check 강제, 릴리스 mock 검사를 각각 제거 | 각각 1·1·3·1건 실패로 탐지, 복원 |
| 번들 | `pnpm check:bundle` | 통과, 23개 파일(App Check 지연 청크 추가) |
| 환경 점검 실행 | `pnpm release:check` | **배포 불가**: 현재 셸에 운영 값 없음, APPROVED 0 < 6(의도한 판정) |
| **실제 Claude API 호출** | `pnpm ai:regression <caseId> --real [--grader]` | **미실행**(사용자 승인 필요) |
| **실제 Firebase·Vercel 배포, Rules·인덱스 배포, 실제 시드** | `docs/RELEASE.md` | **미실행**(프로젝트 없음, 사용자 승인 필요) |
| **App Check 실제 연동** | — | **미실행**(서버 분기만 가짜 검증기로 확인. 클라이언트 토큰 발급은 테스트하지 않음) |
| **운영 예산·알림 설정** | `docs/RELEASE.md` 5절 | **미실행**(사람이 콘솔에서 설정) |
| **실기기 모바일, VoiceOver/TalkBack, 배포 후 수동 여정** | `docs/RELEASE.md` 4절 | **미실행**(배포 후 사람이 수행) |

수용 기준 상태: 승인 전 배포·유료 리소스 생성 없음(충족). 배포 후 여정 확인은 배포가 없어 미충족. 알려진 제한은 `docs/RELEASE.md` 8절에 기록. **출시 차단: 승인 사건 0/6, 실제 모델 회귀 미실행.**

## 사건 초안 5개 추가 (2026-10-31)
사용자 요청으로 Claude API 없이 Claude가 직접 작성했다. 모두 **DRAFT**이며 자체 검토만 거쳤고 독립 검토가 아니다. 검토 보고서는 `content/reviews/`.

| ID | 제목 | 장르·난이도 | 사실 | 질문 예제 | 회귀 | 가장 큰 잔여 위험 |
|---|---|---|---|---|---|---|
| `overpriced-lottery` | 당첨금보다 비싼 복권 | 범죄·쉬움 | 18 | 34 | 15 | 제안 금액이 과함, 돈세탁 소재 |
| `one-am-voice` | 새벽 한 시의 목소리 | 공포·보통 | 21 | 35 | 15 | 자기 딸과 다른 아기를 착각한다는 전제 |
| `passengers-who-stay` | 내리지 않는 손님들 | 일상·보통 | 18 | 36 | 15 | 편의적인 숫자, 실적 부풀리기 소재 |
| `seven-oclock-outage` | 아침 일곱 시의 불통 | 미스터리·보통 | 19 | 34 | 15 | 실제 사례 착안, 기술 전문가 확인 필요 |
| `book-that-never-left` | 몰래 나가지 않은 책 | 미스터리·어려움 | 20 | 39 | 15 | 표지와 책 두께 차이, 도서관 절차 |

검증: `pnpm cases:validate` 6개 통과(오류·경고 0), `pnpm release:check`는 APPROVED 0 < 6으로 배포 불가 유지. mock 회귀는 판정 10/20(품질 지표 아님), 채점 3/3. **실제 모델 회귀, 사람 검수, 실제 플레이 미실행.**

## 사건 전면 교체: 짧은 진상 추리 형식 6개 (2026-10-31)
사용자가 기존 초안 6개를 반려하고 살인 사건 위주로 다시 쓰도록 요청했고(`d53ad73`), 이어서 범인 추정이 무리하다며 원작 게임처럼 짧은 상황에서 진상을 맞히는 형식을 예시로 주었다. 그래서 도입문을 2~4문장으로 줄이고 "사건의 진상은?"으로 끝내며, 루브릭을 필수 키워드 3개(합 100점)로 바꿨다. 예시 사건 자체는 사용하지 않았다. Claude API 없이 Claude가 직접 작성했으며 모두 **DRAFT**, 자체 검토만 거쳤고 독립 검토가 아니다. 이전 초안은 git 기록에 있다.

| ID | 제목 | 장르·난이도 | 사실 | 질문 예제 | 회귀 | 가장 큰 잔여 위험 |
|---|---|---|---|---|---|---|
| `funeral-envelope` | 3천만 원짜리 조의금 | 범죄·쉬움 | 13 | 33 | 15 | 의뢰받은 사람이 돈을 돌려주는 설정의 현실성 |
| `quiet-upstairs` | 사흘의 정적 | 범죄·쉬움 | 13 | 33 | 15 | 소음 중단만으로는 증거가 약함 |
| `snoring-passenger` | 코 고는 손님 | 범죄·보통 | 13 | 33 | 15 | 수면 앱 기능과 음량의 현실성 |
| `letter-on-floor` | 바닥의 한 글자 | 미스터리·보통 | 15 | 32 | 15 | 머리 부상 후 글자를 쓸 수 있는지 |
| `last-note` | 먼저 간다 | 미스터리·보통 | 14 | 34 | 15 | 유서 소재, 선례와의 유사성 미확인 |
| `covered-mirrors` | 거울을 다 덮은 집 | 공포·어려움 | 16 | 38 | 15 | 치매 노인 학대·살해 소재 |

- 테스트 픽스처를 `snoring-passenger`로 바꿨다. `validate-case.test.ts`의 두 테스트는 옛 사건 내용에 묶여 있어 같은 검사를 새 데이터 기준으로 고쳤고, 약화하지 않았다.
- `everyday` 장르의 사건이 없어 해당 필터는 빈 상태로 보인다. 질문 상한(40)과 힌트 방식(요청형 3단계)은 바꾸지 않았다.
- 검증: `pnpm cases:validate` 6개 통과, 당시 단위 262/262, 통합 387/387, typecheck·lint·format 통과, mock 판정 5~10/20(품질 지표 아님), 채점 3/3, `pnpm release:check`는 APPROVED 0 < 6으로 배포 불가 유지. **E2E(콘텐츠 비의존), 실제 모델 회귀, 사람 검수, 실제 플레이 미실행.**

## 원작 규칙 반영과 사건 구체화 (2026-10-31)
- 규칙(ADR-025): 질문 상한 35, 목표 15 표시, 질문 10개마다 힌트 자동 공개, 먼저 연 힌트당 최종 점수 -10, 키워드 개수 표시.
- 사건 6개에 이름·나이·시각·장소·금액을 넣었다. 첫 사건은 3천만 원이 조의금 봉투에 들어가지 않아 500만 원 선금으로 바꾸고 제목을 「오백만 원짜리 조의금」으로 바꿨다. 모두 **DRAFT**.
- 검증: `pnpm cases:validate` 6개 통과, typecheck·lint·format 통과, 단위 266/266, 통합 390/390, E2E 128/128, `pnpm check:bundle` 통과, mock 판정 6~10/20(품질 지표 아님), 채점 3/3, `pnpm release:check`는 APPROVED 0 < 6으로 배포 불가 유지. **실제 모델 회귀, 사람 검수, 실제 플레이 미실행.**

## 사건 6개 승인 (2026-10-31)
사용자 yurimeeee가 대화에서 6개 사건을 일괄 승인했고(`reviewedBy: yurimeeee`) `validation.status`를 APPROVED로 기록했다. 항목별 체크리스트 기록은 없다. 승인은 파일 상태일 뿐이며 어떤 환경에도 시드하지 않았다. **실제 모델 회귀, 실제 플레이, 실제 Firebase·Vercel 배포 미실행.**

## 실제 모델 회귀 (2026-10-31)
모델 `claude-haiku-5-5`(판정), `claude-sonnet-5-5`(채점). 첫 실행 판정 111/120, 채점 24/24. 프롬프트 수정 후(ADR-026) 판정 235/240(2회 실행, 서로 다른 문항 3개에서 5회 실패). **남은 실패 문항 3개는 미해결이며 `pnpm ai:regression`은 해당 사건에서 실패로 끝난다.** 판정 1문항 비용 실측 약 $0.0001(캐시 적중 기준). Firestore 배포, 시드, Vercel 배포는 미실행.

## 첫 배포 (2026-10-31)
Firebase `detective-game-migung`에 규칙·인덱스를 배포하고 사건 6개를 시드했으며, Vercel Production(`001c911`)에 배포했다. `pnpm smoke:deploy --min-cases=6` 통과. 로컬 단위 267/267, 통합 390/390, E2E 128/128. 배포 중 발견한 문제는 ADR-027. **미실행: 실제 환경 수동 여정(RELEASE 4장), 실기기 QA, App Check. 이후 사용자가 Blaze로 전환해 `rateLimits` TTL을 배포했다. 미확인: Anthropic·Google Cloud 예산 알림 설정 여부 미확인.**

## 사건 3개 v2 (2026-10-31)
실제 플레이 후 유추가 어렵다는 의견에 따라 `last-note`, `letter-on-floor`, `covered-mirrors` 도입문에 실마리 문장을 넣고 근거 사실을 추가했다(contentVersion 2). `funeral-envelope`은 사용자 요청으로 바꾸지 않았다. **운영 시드와 v2의 실제 모델 회귀 미실행.**

## 판정 답변에 명제 표시 (2026-11-01)
YES/NO 답변에 모델이 읽은 평서문을 함께 보여 준다(ADR-029). 단위 278/278, 통합 392/392, E2E 129/129, `pnpm check:bundle` 통과. **실제 모델 회귀와 배포 미실행.** 평서문 표시 비율과 실제 문구는 실제 모델로 확인해야 한다.
- 실제 판정 회귀(claude-haiku-5-5): 사건 6개 119/120, 평서문 표시 84/89, 지시문 공격 질문 전부 통과. 실패 1건은 "누가 ...잘라 냈나요?"로, 예/아니오 질문이 아니라 CLARIFY가 타당해 질문을 "누군가"로 고쳤다. 치환 오타 "대리만석"도 회귀 파일에서 고쳤다(사건 파일에는 없음). 비용 약 $0.016. 채점 회귀는 v2로 다시 돌리지 않았다.

## 플레이 중 발견: 코 고는 손님 v2 (2026-11-01)
채점 기준 R2가 사실과 모순되어 고쳤고 관련 질문 예제 3개를 추가했다. 평서문 검사에 축약 과거형 글자를 허용했다. **운영 시드, 코드 배포, 실제 채점 회귀 미실행.**

## 배포 후 수동 확인 (2026-11-01, 사용자 실행)
배포 사이트에서 확인: 사건 해결, 지시문 공격 5개(사건 내용 유출 없음), 지시문 뒤 일반 질문 정상 판정, 다른 브라우저의 세션 URL 차단, 포기 시 진상 공개와 내 기록, 휴대폰 키보드가 입력창을 가리지 않음. **미확인: VoiceOver·TalkBack, iOS·Android 기기별 차이, Firestore 콘솔의 TTL 활성 상태, `[ai]` 로그에 원문이 없는지.**


## App Check 적용 (2026-11-01)
`ReCaptchaEnterpriseProvider`로 변경 후 운영 배포(ADR-030). `APP_CHECK_ENFORCE=true` 상태에서 토큰 없는 요청과 가짜 토큰은 403, 헤드리스 Chromium에서는 토큰 발급과 세션 생성(201)·조회(200) 성공. 단위 279/279, 스모크 통과. 통합·E2E 미실행(키 없는 환경에서는 이 코드가 실행되지 않음). 사용자가 강제 상태의 운영 사이트에서 질문 판정이 정상으로 나오는 것을 확인했다. reCAPTCHA 배지는 App Check가 숨겨 크기가 0×0이므로 겹치지 않고, 안내 문구를 하단에 표시했다.

## 운영 로그와 스크린 리더 확인 (2026-11-01, 사용자 실행)
Vercel 런타임 로그 24줄: `[ai] judge` 2줄은 ID·모델·판정·토큰 수·시간만 담고 질문 원문이 없다. 채점 로그는 이 범위에 없어 미확인. 스크린 리더가 내용을 읽어 주는 것을 사용자가 확인(기기와 항목별 결과는 기록 없음).

TTL: Google Cloud 콘솔에서 `rateLimits.expiresAt` 정책이 '제공 중'(Serving), 만료 오프셋 0초인 것을 사용자가 확인.

Vercel 환경 변수 13개를 모두 Production 전용으로 변경(사용자 실행, 이름과 범위만 API로 확인, 값은 미확인). Preview에는 운영 값이 없어 동작하지 않는다. dev Firebase 프로젝트는 만들지 않았으며, Preview가 필요해지면 `docs/RELEASE.md` 절차로 만든다.

실제 채점 회귀(claude-sonnet-5-5, 2026-11-01): 고친 사건 4개(`snoring-passenger`, `letter-on-floor`, `last-note`, `covered-mirrors`) 각 4/4, 합계 16/16. 입력 23,850, 출력 3,678 토큰, 표 가격 기준 약 $0.08.

## 사건 추가: 끊지 마세요 (2026-11-01, DRAFT)
`keep-the-line`「끊지 마세요」(범죄·보통, 사실 15, 질문 예제 37, 회귀 15)를 추가했다. 보이스피싱범이 끊지 말라고 한 전화로 살인을 듣고 자수하는 이야기다. 작성자 자체 검토만 거쳤다(`content/reviews/keep-the-line.md`). 이미지는 Claude가 그린 임시 그림이다. 공개 사건 수 6개는 그대로이고 운영 시드는 하지 않았다. **사람 승인, 이미지 교체, 실제 모델 회귀, 실제 플레이 미실행.**

## 사건 초안 5개 추가 (2026-11-01, DRAFT)
사용자가 한꺼번에 검수하겠다며 추가를 요청했다. 모두 작성자 자체 검토만 거쳤고 이미지는 Claude가 그린 임시 그림이다. 공개 사건 수 6개는 그대로이고 운영 시드는 하지 않았다. **사람 승인, 이미지 교체, 실제 모델 회귀, 실제 플레이 미실행.**

| ID | 제목 | 장르·난이도 | 사실 | 질문 예제 | 회귀 | 가장 큰 잔여 위험 |
|---|---|---|---|---|---|---|
| `ten-oclock-sweep` | 열 시의 청소 | 범죄·쉬움 | 13 | 30 | 15 | 예약 전송과 청소 지도는 기기마다 다름 |
| `one-minute-hands` | 일 분의 손짓 | 미스터리·보통 | 14 | 35 | 15 | 농인·수어 묘사를 당사자나 전문가에게 확인하지 않음 |
| `thursday-funeral` | 발인은 목요일 | 범죄·보통 | 14 | 33 | 15 | 범인이 현장에 가는 것이 공황 상태의 실수에 기댐 |

2026-11-02: 사용자 요청으로 `extra-change`「천 원 더」(일상·쉬움)와 `nursery-voice`「아기방의 목소리」(호러·어려움)를 뺐다. 파일은 git 기록(`b4f9d4c`)에 있다. 일상 장르 사건은 다시 없다.

## 사건 4개 승인 (2026-11-02)
사용자 yurimeeee가 대화에서 `keep-the-line`, `ten-oclock-sweep`, `one-minute-hands`, `thursday-funeral`을 일괄 승인했고(`reviewedBy: yurimeeee`) `validation.status`를 APPROVED로 기록했다. 항목별 체크리스트 기록은 없다. 승인은 파일 상태일 뿐이며 어떤 환경에도 시드하지 않았다. 이미지는 아직 Claude가 그린 임시 그림이다. **실제 모델 회귀, 실제 플레이, 운영 시드 미실행.**
- 2026-11-02: 승인 직후 사용자가 "현실성 떨어지고 개연성 없다"고 해 4개를 모두 폐기했다(승인 철회, 시드 전이라 운영 영향 없음). 원인은 트릭을 먼저 정하고 생기는 구멍을 "몰랐다", "확인하지 않았다" 같은 사실 추가로 막은 것이다(CASE-REVIEWER 10번 위반). 파일은 git 기록(`a97f86d`)에 있다.

## 개연성 기준으로 새로 쓴 사건 3개 (2026-11-02, DRAFT)
폐기한 4개 대신 "이상한 사실 하나에 설명 하나, 우연·경찰 실수·범인의 어리석음 없이 성립"을 기준으로 다시 썼다. 기준을 통과하지 못한 후보는 버려 3개만 남겼다. 작성자 자체 검토만 거쳤고 이미지는 임시 그림이다. 공개 사건 수 6개는 그대로이다. **사람 승인, 이미지 교체, 실제 모델 회귀, 실제 플레이 미실행.**

| ID | 제목 | 장르·난이도 | 사실 | 질문 예제 | 회귀 | 가장 큰 잔여 위험 |
|---|---|---|---|---|---|---|
| `monthly-allowance` | 매달 1일 | 범죄·쉬움 | 12 | 33 | 15 | 실제 사망 은폐 사건들과 닮아 소재가 무거움 |
| `claim-form` | 접수하지 않은 청구서 | 범죄·보통 | 13 | 32 | 15 | 피보험자 서면 동의 규정을 법률 자료로 확인하지 않음 |
| `fed-cat` | 굶지 않은 고양이 | 미스터리·보통 | 13 | 34 | 15 | 고양이는 닷새를 굶어도 버틸 수 있어 단서의 강도가 약할 수 있음 |
- 2026-11-02: 사용자가 이 3개도 개연성이 떨어진다고 해 모두 폐기했다(파일은 `10051b1`에 있음). 이후로는 전체를 쓰기 전에 한 줄 전제를 먼저 보여 주고 사용자가 고른 것만 사건으로 만든다.

## 전제 먼저 고른 사건 3개 (2026-11-02, DRAFT)
한 줄 전제 8개를 먼저 보여 주고 사용자가 고른 1·2·3번만 사건으로 썼다. 사람이 그 상황에서 할 법한 행동 하나가 진상을 드러내도록 짰다. 작성자 자체 검토만 거쳤고 이미지는 임시 그림이다. 공개 사건 수 6개는 그대로이다. **사람 승인, 이미지 교체, 실제 모델 회귀, 실제 플레이 미실행.**

| ID | 제목 | 장르·난이도 | 사실 | 질문 예제 | 회귀 | 가장 큰 잔여 위험 |
|---|---|---|---|---|---|---|
| `event-folder` | 사고 한 번 없던 차 (처음 제목: 텅 빈 상시 녹화) | 범죄·쉬움 | 13 | 34 | 15 | 이벤트 영상 보관 방식은 블랙박스마다 다름 |
| `neighbor-dog` | 옆집에서 잔 개 | 범죄·쉬움 | 13 | 32 | 15 | 진상이 쉽게 짐작될 수 있음 |
| `clear-water` | 이 저수지가 아니다 | 미스터리·보통 | 14 | 33 | 15 | 규조류를 모르면 추리가 어려워 힌트에 의존 |

### 재검수 (2026-11-03)
- `event-folder`: **FAIL**. 블랙박스는 운전하는 동안 계속 녹화하므로 상시 녹화 폴더가 비어 있을 수 없다. 2주 전 상시 영상은 지우지 않아도 덮어쓰인다. → 재설계: 정우는 영상을 지우지 않았고 덮어쓰기를 믿고 카드를 그대로 두었다. 현수는 사고 이력을 확인하려고 이벤트 폴더를 보았다. 제목을「사고 한 번 없던 차」로 바꿨다(사실 13, 질문 예제 34, 회귀 15).
- `neighbor-dog`: PASS(조건부). 택시 이동은 중간 위험으로 남김.
- `clear-water`: PASS(조건부). 부검의 단정을 "익사했다고 보기는 어렵다"로 한 단계 낮췄다.
- 목 회귀: 6/20·5/20·5/20, 채점기 3/3씩. 승인 사건 funeral-envelope도 목 기준 6/20으로 같은 수준이다. 실제 모델 회귀는 미실행(비용 발생, 승인 필요).

### 개선 (2026-11-03)
- `neighbor-dog`: 택시로 집에 다녀오던 설정을 걸어서 20분 거리의 동네 찜질방으로 바꿨다(범인의 어리석음 하나 제거). 질문 예제 33개.
- `clear-water`: 사는 곳을 마을 외곽 단독주택으로, 수아의 휴대폰은 집에 두고 나갔다고 정했다(플레이어가 곧 물을 질문에 대한 근거). 질문 예제 34개.
- `event-folder`: 바꾸지 않음. 남은 위험(카드를 빼지 않은 이유)은 사실을 덧대지 않으면 줄일 수 없어 그대로 둔다.

## 사건 3개 승인 (2026-11-03)
사용자 yurimeeee가 대화에서 `event-folder`, `neighbor-dog`, `clear-water`를 일괄 승인했고(`reviewedBy: yurimeeee`) `validation.status`를 APPROVED로 기록했다. 항목별 체크리스트 기록은 없다. 승인은 파일 상태일 뿐이며 어떤 환경에도 시드하지 않았다. 이미지는 아직 Claude가 그린 임시 그림이다. **실제 모델 회귀, 실제 플레이, 운영 시드 미실행.**
- 2026-11-04: 사용자 요청으로 운영 Firebase `detective-game-migung`에 시드했다(`pnpm cases:seed --confirm-project=detective-game-migung`). 결과: 3개 published(v1), 기존 6개 unchanged. 운영 `/api/cases`가 9개를 반환하고 `pnpm smoke:deploy --min-cases=9` 통과. 이미지는 임시 그림 그대로 공개되었다. **실제 모델 회귀, 실제 플레이 미실행.**

## 전제 먼저 고른 사건 1개 (2026-11-04, DRAFT)
사용자가 범죄·호러 위주의 전제 7개 중 1·4번을 골랐다. 작성자 자체 검토만 거쳤고 이미지는 Claude가 그린 임시 그림이다. 운영 공개 사건 9개는 그대로이다. **사람 승인, 이미지 교체, 실제 모델 회귀, 실제 플레이 미실행.**

| ID | 제목 | 장르·난이도 | 사실 | 질문 예제 | 회귀 | 가장 큰 잔여 위험 |
|---|---|---|---|---|---|---|
| `stranger-jesa` | 모르는 이름의 지방 | 범죄·보통 | 14 | 30 | 15 | 가해자를 연민하게 그려 피해자 시선이 빠졌다는 의견 가능 |

목 회귀 5/20, 채점기 3/3(목 판정기 기준, 품질 지표 아님). 함께 쓴 `fingerprint-door`「지문으로 열린 문」은 사용자가 1번만 남기라고 해 커밋 전에 지웠다(생성 데이터는 scratchpad에만 있음).

## 사용자 원안을 고친 사건 1개 (2026-11-05, DRAFT)
- 같은 날 쓴 `safe-elsewhere`「부인은 안전합니다」, `noon-shadow`「4시 58분의 그림자」는 사용자 요청으로 커밋 전에 버렸다(생성 데이터는 scratchpad에만 있음).
- 사용자가 붙여 준「꺼진 복도등」원안은 범인이 센서를 시험할 때 다른 층 CCTV에 얼굴이 찍히고, 불이 꺼진 뒤에도 움직이면 다시 켜지는 결함이 있었다. 사용자 동의를 받아 '불이 켜지지 않은 이유'로 뒤집었다.
- 2차 수정: 복도 CCTV(적외선 없음, 303호 문은 화면 밖이라는 배경 설정 2개)를 301호 할머니의 목격으로 바꿔 배경 설정을 1개(출입구 말고는 CCTV 없음)로 줄였다. 피해자가 다친 뒤 일어났다가 밤사이 뇌출혈로 숨지게 해, 범인이 신고하지 않은 이유를 자연스럽게 했다.
- `unlit-hallway`「켜지지 않은 복도등」(범죄·보통, 사실 13, 질문 예제 37, 회귀 15). 목 회귀와 채점기 결과는 아래 검증 참고(품질 지표 아님). **사람 승인, 이미지 교체, 실제 모델 회귀, 실제 플레이 미실행.**

## 화면 문구 정리 (2026-12-06)
사용자 승인으로 문구 7건을 고쳤다. 홈 소개가 판정을 예/아니오 2가지로만 설명하던 것을 5가지 판정에 맞췄고, 홈 3단계에 합격 기준(`PASS_SCORE`)을 넣었다. 빈 사건 목록의 "곧 추가됩니다" 약속과 "검수를 마친 사건" 반복(메타 설명·홈·빈 목록)을 지우고 목록 부제 한 곳만 남겼다. 진행 상황 "목표"를 "권장"으로, 결과 화면 힌트 감점 문장을 다듬었고 홈 `STEP n`을 `n단계`로 바꿨다. lint·typecheck·unit 통과, **e2e·build 미실행**.

## 화면 디자인 점검 (2026-12-06)
로컬 에뮬레이터(목 AI)에서 홈·목록·상세·플레이·결과·기록 화면을 데스크톱과 375px로 찍어 보고 고쳤다.
- 모바일 헤더: 로그인 후 "미궁"이 세로로 쪼개지고 "사건 목록"이 두 줄로 꺾이던 문제를 고쳤다. 375px에서는 "미궁"을 숨기고 계정 버튼을 아이콘으로 바꿨다(접근 가능한 이름 "익명 플레이어"는 유지).
- 사건 카드의 장르 배지가 카드 배경과 같은 색이라 보이지 않던 것을 강조색 배지로 바꿨다.
- 목록 첫 줄 카드 3장의 이미지를 지연 로딩하지 않는다(LCP 경고).
- 결과 화면의 "의견 보내기" 버튼 높이를 옆 버튼과 맞췄다.
- 홈: 헤더 로고와 겹치던 "MIGUNG" 머리글을 지우고, 진행 방법 카드 3장을 구분선 목록으로 바꿨다.
lint·typecheck·unit 통과, **e2e·build 미실행**.

## 사건 이미지 교체 (2026-12-06)
사용자가 준 그림으로 `event-folder`, `clear-water`, `neighbor-dog`의 대표 이미지를 바꿨다(같은 경로의 jpg, 542px). 경로가 같아 사건 데이터 재시드는 필요 없고, 운영 반영은 배포 후에 된다. 검토 때 `clear-water`(저수지와 집 세면대)와 `event-folder`(사고 난 흰 차)가 진상을 암시할 수 있다고 알렸고, 사용자가 이대로 쓰기로 했다.

## Next.js 보안 패치 (2026-12-06)
`next`·`eslint-config-next`를 16.4.3에서 16.4.6으로 올렸다. `pnpm audit`의 Next.js 권고 7건(`use cache` 캐시 누출·오염, 이미지 최적화 SVG 우회, 응답 주입 등, 16.4.5에서 수정)이 모두 사라졌다. 같은 16.4 라인의 패치 업그레이드라 코드 변경과 코드모드는 없다. lint·typecheck·unit(300)·build·check:bundle·integration(392)·e2e(129) 통과.
- 남은 권고: Firebase SDK의 하위 의존성(`@grpc/grpc-js`, `websocket-driver`, `cross-spawn`, `minimatch`, `glob`, `fast-xml-parser`). Firebase 패키지를 올려야 하므로 별도로 처리한다.

## 의존성 보안 권고 정리 (2026-12-07)
`firebase` 13.1.0→13.4.0, `firebase-admin` 14.5.0→14.5.1, `firebase-tools` 15.34.2→15.38.1로 올렸다. 상위 패키지를 올려도 하위 버전이 그대로여서 `pnpm.overrides`로 같은 메이저 안의 수정 버전을 강제했다: `@grpc/grpc-js` ^1.13.6, `websocket-driver` ^0.8.0, `fast-xml-parser` ^5.12.1, `cross-spawn` ^7.1.0, `hono` ^4.13.16, `@hono/node-server` ^2.1.6, `ws` ^8.23.0. `pnpm audit`은 52건(critical 2·high 31)에서 29건(critical 0·high 20·moderate 9)으로 줄었고, 앱 런타임(`firebase`, `firebase-admin`) 경로의 권고는 0건이다.
- 남은 권고는 모두 개발 도구 경로(`firebase-tools`의 `tar`·`glob`·`minimatch`·`uuid`·`@opentelemetry/core`, `eslint-config-next`의 `minimatch`)이고, 메이저 버전을 바꿔야 해서 강제하지 않았다. 상위 패키지가 올리면 다시 본다.
- lint·typecheck·unit(300)·integration(392)·build·check:bundle·e2e(129) 통과. 테스트 로그에 `MetadataLookupWarning`(오프라인에서 GCP 메타데이터 조회 실패 경고)이 찍힌다. 테스트 결과에는 영향이 없다.
