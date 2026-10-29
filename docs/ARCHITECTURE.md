# Architecture
Browser (Next.js React, Firebase Client Auth) → Next.js Route Handlers (Firebase ID Token verification, session ownership, Zod, rate limit, state machine) → Firestore via Admin SDK + Anthropic API.
All Firestore client access is denied by Rules (ADR-003); public cases are served only via read-only public API. caseSecrets are server-only. Questions and attempts write only through server. No raw secret payloads in SSR HTML, RSC flight, client JS, analytics, logs or errors.
Question concurrency: reserve operation using short Firestore transaction (session version, requestId, inFlight lease expiry) → external Claude call → finalize in separate transaction with lease owner/version check → recover expired leases. Never keep Firestore transaction open during network call.
Session terminal states: SOLVED, FAILED, GAVE_UP, EXPIRED (ADR-004); terminal result endpoint only. App Check + server quota + cost monitoring. Separate dev/prod Firebase projects.
