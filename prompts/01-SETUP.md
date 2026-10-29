# 01 — Next.js 환경 초기화

## 시작 전 필수
`prompts/00-MASTER.md`와 현재 `docs/*`, `CLAUDE.md`, Git 상태를 확인한다. 이전 단계의 완료 조건과 테스트를 재확인한다. 이 단계에서 변경할 파일, API/데이터 계약, 위험, 테스트 계획을 먼저 간결히 보고한다.

## 구현 범위
빈 저장소/기존 코드 확인; Next.js App Router+TypeScript strict+Tailwind+shadcn/ui 설치; @/* alias; ESLint/Prettier; Vitest+RTL+Playwright; scripts(dev,build,lint,typecheck,test,test:e2e); .env.example; .gitignore; README; Node 및 패키지 호환 버전 고정.

## 수용 기준
dev 서버, lint, typecheck, build, 테스트 기본 스모크 성공. 환경변수와 비밀키가 Git에 없는지 확인.

## 테스트 및 보고
관련 typecheck, lint, build, unit, integration, Playwright를 가능한 범위에서 실행한다. 실제로 실행하지 못한 검증은 '미실행'이라고 기록한다. `docs/PROGRESS.md`, `docs/DECISIONS.md`와 관련 명세를 갱신한다. 변경 파일, 주요 결정, 실행 명령과 결과, 남은 위험을 보고한다. 사용자 확인 후 다음 단계로 진행한다.
