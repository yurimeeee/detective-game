# 개발 중 Claude Code가 구현할 스크립트
- `validate-cases`: JSON 스키마, 힌트 3개, 루브릭 100점, 25+ 질문, 승인 상태 검사
- `seed-cases`: 승인된 사건만 Firebase Emulator/지정 환경에 멱등 업로드
- `regression-questions`: 질문 예제 동의어/부정형 및 판정 일관성 확인
현재 ZIP에는 실행 가능한 앱이나 Firebase 연결 스크립트가 포함되지 않음. 단계별 프롬프트를 따라 구현한다.
