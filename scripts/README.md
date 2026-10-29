# 스크립트

| 명령 | 파일 | 내용 |
|---|---|---|
| `pnpm cases:validate [파일...]` | `scripts/cases/validate.ts` | 사건 JSON 스키마, 힌트 3개, 루브릭 100점·필수 항목, 25+ 질문, 사실 참조, 같은 질문 판정 충돌, 회귀 데이터(10+ 변형, 동의어/부정형 일관성), 승인 기록 검사. 오류 시 exit 1 |
| `pnpm cases:seed` | `scripts/cases/seed.ts` | APPROVED + 오류 0인 사건만 **Firestore 에뮬레이터**(`demo-*`)에 멱등 업로드. 같은 버전 내용 변경·버전 역행 차단, APPROVED 해제 시 비공개 전환(데이터 삭제 없음) |
| `pnpm cases:new <id>` | `scripts/cases/new.ts` | 템플릿으로 DRAFT 사건·회귀 파일 생성(덮어쓰지 않음) |
| `node scripts/with-java.mjs <cmd>` | | Java 21+ 를 찾아 PATH에 두고 실행(에뮬레이터용) |
| `pnpm check:bundle` | `scripts/check-client-bundle.mjs` | 클라이언트 번들 비밀·서버 코드 검사 |

- `regression-questions`(회귀 데이터로 실제 판정 엔진 실측)는 판정 엔진이 생기는 STEP 08에서 구현한다.
- 실제 Firebase 프로젝트 대상 시드는 STEP 12에서 사용자 명시 승인 후 활성화한다.
- CLI는 `tsx --conditions=react-server`로 실행된다(`server-only` 모듈을 Node에서 사용하기 위함).
