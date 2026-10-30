# MIGUNG — Claude Code MVP 실행 패키지

이 ZIP은 **완성된 게임 소스가 아닌**, Claude Code에 프로젝트 설정부터 MVP까지 단계별 구현을 맡기기 위한 **작업 지시서·스키마·사건 생성/검증 템플릿**입니다.

## 실행 순서

1. 빈 Git 저장소를 생성하고 Claude Code를 실행합니다.
2. `prompts/00-MASTER.md`를 먼저 전달합니다.
3. `prompts/01-SETUP.md`부터 번호대로 하나씩 전달합니다.
4. 매 단계 `docs/ACCEPTANCE.md`의 통과 조건과 테스트 실행 결과를 확인합니다.
5. `prompts/05-CASE-PIPELINE.md`에서 사건 생성/검증을 별도 수행합니다. 검수되지 않은 예시 사건은 공개하지 않습니다.
6. `prompts/12-RELEASE.md`는 사용자의 명시적 승인 후 배포합니다.

## 포함 내용

- 00~12 단계별 상세 Claude Code 프롬프트
- PRD, 아키텍처, 데이터 모델, API, 테스트/완료 기준
- 사건 생성·적대적 검증·질문 판정·채점 프롬프트
- 사건 JSON 샘플(미검수, 배포 금지)
- 샘플 질문 판정 회귀 테스트 데이터

## 주요 결정

- Next.js App Router / TypeScript strict / Tailwind / shadcn/ui / Firebase Auth+Firestore / Firebase Admin SDK / Anthropic Claude API
- 익명 로그인, 싱글 플레이, 3단계 힌트, 최대 3회 정답 제출, 질문 최대 40회 (초기 정책)
- 진상·힌트·채점 기준은 서버 전용, 클라이언트에 사전 전송 금지
- 실시간 사건 생성은 MVP 범위 밖. 개발 중 사전 생성·검수·등록
- AI 응답은 참고 판단이며, 서버가 권한·상태·점수를 확정

---

## 개발 환경 (STEP 01)
- Node **24 LTS** (`.nvmrc`), pnpm 10 (`packageManager` 고정). `nvm use` 후 작업.
- Next.js 16.4 App Router · React 19.3 · TypeScript strict · Tailwind 4 · shadcn/ui(base-nova, Base UI)

```bash
nvm use
pnpm install
cp .env.example .env.local   # 기본값은 로컬 에뮬레이터용. 실제 비밀은 커밋 금지
pnpm emulators               # 별도 터미널: Auth 9099 / Firestore 8080 / UI 4000 (Java 21+ 필요)
pnpm dev                     # http://localhost:3000
```

| 명령 | 내용 |
|---|---|
| `pnpm dev` / `pnpm build` / `pnpm start` | 개발 서버 / 프로덕션 빌드 / 빌드 실행 |
| `pnpm lint` | ESLint (next core-web-vitals + TS + prettier) |
| `pnpm typecheck` | 라우트 타입 생성 후 `tsc --noEmit` |
| `pnpm format` / `pnpm format:check` | Prettier |
| `pnpm test` | Vitest + RTL 단위 테스트 |
| `pnpm emulators` | Firebase Auth/Firestore 에뮬레이터 (`demo-migung`) |
| `pnpm test:integration` | 에뮬레이터 위 통합 테스트 (토큰 검증, Firestore Rules) |
| `pnpm test:e2e` | 에뮬레이터 + 빌드 + 번들 검사 후 Playwright (3100 포트). 최초 1회 `pnpm exec playwright install chromium` |
| `pnpm check:bundle` | 빌드 산출물에 서버 코드·비밀이 없는지 검사 |

Java: 에뮬레이터는 JDK 21+가 필요합니다. `scripts/with-java.mjs`가 `JAVA_HOME`, PATH, macOS `java_home`, Homebrew `openjdk`에서 자동으로 찾습니다.

## 운영

출시 절차, 환경 변수, 예산·알림, 롤백은 [`docs/RELEASE.md`](docs/RELEASE.md)를 따릅니다.

| 명령 | 내용 |
|---|---|
| `pnpm release:check` | 운영 환경 변수와 승인 사건 수 점검(읽기 전용) |
| `pnpm smoke:deploy <url> [--min-cases=6]` | 배포 후 공개 경로 스모크. 계정·데이터를 만들지 않고 AI를 호출하지 않음 |
| `pnpm ai:regression <caseId> [--grader] [--real]` | 판정·채점 회귀. 기본 mock. `--real`은 비용 발생 |
| `pnpm cases:seed [--confirm-project=<ID>]` | APPROVED 사건 시드. 기본 에뮬레이터 |
