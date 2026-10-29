# Progress

Current: **STEP 02 완료 — 사용자 승인 대기**. STEP 00 승인 완료(2026-10-30, ADR-001~007·009 Accepted, pnpm, 단계별 커밋).

| STEP | 상태 | 비고 |
|---|---|---|
| 00 분석·계획 | 완료·승인 | CLAUDE.md, DECISIONS(ADR-001~009) |
| 01 환경 초기화 | 완료·승인 | |
| 02 디자인 시스템·반응형 셸 | 완료, 승인 대기 | 아래 결과 |
| 03~12 | 미착수 | |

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

남은 위험: Firebase 에뮬레이터 JDK 21 요구 여부 미확인(로컬 JDK 17) — STEP 03 시작 시 확인. Next 16 Cache Components와 인증 데이터 캐시 경계(ADR-010).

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
