# 12 — 배포·베타·인수

## 시작 전 필수
`prompts/00-MASTER.md`와 현재 `docs/*`, `CLAUDE.md`, Git 상태를 확인한다. 이전 단계의 완료 조건과 테스트를 재확인한다. 이 단계에서 변경할 파일, API/데이터 계약, 위험, 테스트 계획을 먼저 간결히 보고한다.

## 구현 범위
Vercel 빌드/환경변수 체크리스트, dev/prod Firebase 분리, 인덱스/Rules 배포 계획, 6개 이상 APPROVED 사건 검수, 실제 API 소규모 스모크, 운영 예산·알림, 베타 피드백 수집, rollback 계획, README 운영 가이드.

## 수용 기준
사용자 명시적 승인 전 실제 배포/유료 리소스 생성 금지; 배포 후 주요 여정 수동/자동 확인; 알려진 제한 기록.

## 테스트 및 보고
관련 typecheck, lint, build, unit, integration, Playwright를 가능한 범위에서 실행한다. 실제로 실행하지 못한 검증은 '미실행'이라고 기록한다. `docs/PROGRESS.md`, `docs/DECISIONS.md`와 관련 명세를 갱신한다. 변경 파일, 주요 결정, 실행 명령과 결과, 남은 위험을 보고한다. 사용자 확인 후 다음 단계로 진행한다.
