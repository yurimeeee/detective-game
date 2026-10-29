# 05 — 사건 생성·검증·등록 파이프라인

## 시작 전 필수
`prompts/00-MASTER.md`와 현재 `docs/*`, `CLAUDE.md`, Git 상태를 확인한다. 이전 단계의 완료 조건과 테스트를 재확인한다. 이 단계에서 변경할 파일, API/데이터 계약, 위험, 테스트 계획을 먼저 간결히 보고한다.

## 구현 범위
content/cases JSON 스키마, create-case 템플릿, validate-case 명령, 시드 스크립트(멱등/환경 분리), 승인 게이트; prompts/CASE-GENERATOR.md 및 CASE-REVIEWER.md를 참고해 후보 생성→반례 검증→수정→사람 승인. 최소 25개 질문 예제와 동의어/부정형 회귀 데이터.

## 수용 기준
APPROVED만 공개 시드; 누락 필드·논리 모순·질문 판정 충돌 시 차단. 예시 사건은 DRAFT 유지.

## 테스트 및 보고
관련 typecheck, lint, build, unit, integration, Playwright를 가능한 범위에서 실행한다. 실제로 실행하지 못한 검증은 '미실행'이라고 기록한다. `docs/PROGRESS.md`, `docs/DECISIONS.md`와 관련 명세를 갱신한다. 변경 파일, 주요 결정, 실행 명령과 결과, 남은 위험을 보고한다. 사용자 확인 후 다음 단계로 진행한다.
