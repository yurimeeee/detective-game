# 11 — 보안·QA·성능 검증

## 시작 전 필수
`prompts/00-MASTER.md`와 현재 `docs/*`, `CLAUDE.md`, Git 상태를 확인한다. 이전 단계의 완료 조건과 테스트를 재확인한다. 이 단계에서 변경할 파일, API/데이터 계약, 위험, 테스트 계획을 먼저 간결히 보고한다.

## 구현 범위
Firebase Emulator Rules 전수 테스트, 인증/인가/세션 상태, 프롬프트 인젝션, API rate limiting, 비용 상한, 질문 판정 회귀, Playwright 모바일/데스크톱, 접근성, 오류 복구, 로그에서 PII/비밀 제거, 코드 리뷰.

## 수용 기준
P0/P1 결함 0; lint/typecheck/build/unit/integration/E2E 통과. 미검증 항목 명시.

## 테스트 및 보고
관련 typecheck, lint, build, unit, integration, Playwright를 가능한 범위에서 실행한다. 실제로 실행하지 못한 검증은 '미실행'이라고 기록한다. `docs/PROGRESS.md`, `docs/DECISIONS.md`와 관련 명세를 갱신한다. 변경 파일, 주요 결정, 실행 명령과 결과, 남은 위험을 보고한다. 사용자 확인 후 다음 단계로 진행한다.
