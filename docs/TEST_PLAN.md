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
