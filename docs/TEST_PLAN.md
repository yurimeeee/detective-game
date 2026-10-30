# Test plan
Unit: schema, score calculation, required criteria, status transition, hint increments, question limit.
Emulator integration: cases published-only, caseSecrets deny, own session read, other session deny, client write restrictions, token errors.
API integration: session owner, malformed payload, requestId duplicate, concurrency lease, AI timeout recovery, secret non-disclosure.
AI regression: 25+ baseline questions per approved case, 10+ paraphrase/negation variants, adversarial prompt injections, UNKNOWN/CLARIFY behavior. Record model version, review regressions before rollout.
Playwright: anonymous onboarding, filter/select, start, ask, hint, refresh/continue, submit, result, give-up, unauthorized access; 360px/390px/768px/1440px.
Release smoke: actual Claude small-budget integration, real Firebase permissions, Vercel env, mobile keyboard/safe-area, no P0/P1 issues.

## Commands (STEP 03~)
- `pnpm test` — unit (jsdom, `server-only` stubbed)
- `pnpm test:integration` — Vitest under `firebase emulators:exec` (Auth + Firestore emulator): `/api/me` token cases, Rules deny-all for every collection × {unauthenticated, owner, other user}, Admin SDK bypass
- `pnpm test:e2e` — Playwright under emulators; webServer runs `build → check:bundle → start`. `globalSetup` clears Firestore and seeds test-only cases (`tests/e2e/seed-data.ts`, includes a secret marker and an unpublished case) — raw HTML/JSON of public pages and APIs are asserted not to contain them.
- `pnpm check:bundle` — scans `.next/static` for firebase-admin, private keys, server env names, `src/server/`
- Known emulator limitation: ID token signatures are not verified in emulator mode; real-signature check is a release smoke item.
- `pnpm cases:validate` — content lint (CI에서도 실행). 디스크의 모든 사건 파일은 단위 테스트에서도 검증됨.
- Regression data convention: verdict = truth of the question's proposition (Korean negative questions: "…지 않았나요?" false → NO).
- `pnpm ai:regression <caseId> --grader` — 채점기 회귀(지시만 담은 답안은 기준 0개, `--real`에서는 진상 답안 합격). 기본은 mock, `--real`만 실제 호출(비용 발생, 사용자 승인 필요).
- `tests/integration/authz-matrix.test.ts` — 세션 API 전체 × {토큰 없음·형식 오류, 타인, 없는 세션, 위험한 ID}, 종료 상태 × 변경 API, 진행 중 전체 응답과 로그의 비밀 표식 검사. 새 세션 API를 추가하면 `ROUTES`에 넣는다.
- 새 Firestore 컬렉션을 `COLLECTIONS`에 추가하면 Rules 테스트의 `PATHS`에도 넣어야 통과한다.
- `pnpm release:check` / `pnpm smoke:deploy <url>` — 출시 도구. 순수 로직은 `tests/unit/release.test.ts`, 스모크는 `tests/e2e/hardening.spec.ts`가 빌드된 서버와 보호가 없는 가짜 서버 양쪽으로 검증한다.
