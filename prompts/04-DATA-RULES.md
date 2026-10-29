# 04 — 데이터 모델 및 보안 규칙

## 시작 전 필수
`prompts/00-MASTER.md`와 현재 `docs/*`, `CLAUDE.md`, Git 상태를 확인한다. 이전 단계의 완료 조건과 테스트를 재확인한다. 이 단계에서 변경할 파일, API/데이터 계약, 위험, 테스트 계획을 먼저 간결히 보고한다.

## 구현 범위
cases 공개 / caseSecrets 서버 전용 / users / gameSessions / questions / attempts 스키마·Zod; published 상태; DRAFT/REVISE/APPROVED/REJECTED 콘텐츠 상태; 세션 IN_PROGRESS/SOLVED/GAVE_UP/EXPIRED; 상태 전이 함수; Firestore Rules, indexes, repository 및 Emulator 테스트.

## 수용 기준
비공개 읽기/쓰기 차단; 타인 세션 차단; 미공개 사건 숨김; 상태 전이 단위 테스트.

## 테스트 및 보고
관련 typecheck, lint, build, unit, integration, Playwright를 가능한 범위에서 실행한다. 실제로 실행하지 못한 검증은 '미실행'이라고 기록한다. `docs/PROGRESS.md`, `docs/DECISIONS.md`와 관련 명세를 갱신한다. 변경 파일, 주요 결정, 실행 명령과 결과, 남은 위험을 보고한다. 사용자 확인 후 다음 단계로 진행한다.
