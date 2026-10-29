# 08 — Claude 질문 판정 엔진

## 시작 전 필수
`prompts/00-MASTER.md`와 현재 `docs/*`, `CLAUDE.md`, Git 상태를 확인한다. 이전 단계의 완료 조건과 테스트를 재확인한다. 이 단계에서 변경할 파일, API/데이터 계약, 위험, 테스트 계획을 먼저 간결히 보고한다.

## 구현 범위
서버 Anthropic adapter 및 mock; 확정 facts+qaExamples 기반 판정; JSON 구조 검증; YES/NO/IRRELEVANT/CLARIFY/UNKNOWN; 프롬프트 인젝션 방어; 질문 200자/세션 40회; requestId 멱등; 세션별 단일 in-flight 예약/TTL 복구; 에러/타임아웃; 비용/호출량 로그.

## 수용 기준
질문→판정→저장; 동의어/부정 질문 회귀 테스트; 실패 시 잘못된 횟수 증가/중복 과금 위험 완화; 비밀 누출 테스트.

## 테스트 및 보고
관련 typecheck, lint, build, unit, integration, Playwright를 가능한 범위에서 실행한다. 실제로 실행하지 못한 검증은 '미실행'이라고 기록한다. `docs/PROGRESS.md`, `docs/DECISIONS.md`와 관련 명세를 갱신한다. 변경 파일, 주요 결정, 실행 명령과 결과, 남은 위험을 보고한다. 사용자 확인 후 다음 단계로 진행한다.
