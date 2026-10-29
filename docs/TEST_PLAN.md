# Test plan
Unit: schema, score calculation, required criteria, status transition, hint increments, question limit.
Emulator integration: cases published-only, caseSecrets deny, own session read, other session deny, client write restrictions, token errors.
API integration: session owner, malformed payload, requestId duplicate, concurrency lease, AI timeout recovery, secret non-disclosure.
AI regression: 25+ baseline questions per approved case, 10+ paraphrase/negation variants, adversarial prompt injections, UNKNOWN/CLARIFY behavior. Record model version, review regressions before rollout.
Playwright: anonymous onboarding, filter/select, start, ask, hint, refresh/continue, submit, result, give-up, unauthorized access; 360px/390px/768px/1440px.
Release smoke: actual Claude small-budget integration, real Firebase permissions, Vercel env, mobile keyboard/safe-area, no P0/P1 issues.
