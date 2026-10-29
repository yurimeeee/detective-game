# 03 — Firebase와 익명 인증

## 시작 전 필수
`prompts/00-MASTER.md`와 현재 `docs/*`, `CLAUDE.md`, Git 상태를 확인한다. 이전 단계의 완료 조건과 테스트를 재확인한다. 이 단계에서 변경할 파일, API/데이터 계약, 위험, 테스트 계획을 먼저 간결히 보고한다.

## 구현 범위
Firebase Client/Admin 초기화 분리, server-only, Emulator Suite; env 검증; 익명 로그인; 토큰 갱신·로그아웃/오류·재시도; 서버 토큰 검증 helper; Firestore 기본 deny; Emulator 기반 테스트.

## 수용 기준
정상/누락/변조/만료 토큰 테스트, 새로고침 로그인 유지, 클라이언트 번들에 관리자 키 없음.

## 테스트 및 보고
관련 typecheck, lint, build, unit, integration, Playwright를 가능한 범위에서 실행한다. 실제로 실행하지 못한 검증은 '미실행'이라고 기록한다. `docs/PROGRESS.md`, `docs/DECISIONS.md`와 관련 명세를 갱신한다. 변경 파일, 주요 결정, 실행 명령과 결과, 남은 위험을 보고한다. 사용자 확인 후 다음 단계로 진행한다.
