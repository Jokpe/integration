# JEKPE v3.1 — hardening changes

This build implements the code-level recommendations from the system review. The original ZIP is untouched; this folder is the improved working copy.

## Implemented

### Security and trust
- **Admin bootstrap, no self-elevation.** `server.js` creates the platform admin at startup from `ADMIN_EMAIL` + `ADMIN_PASSWORD` and prints a generated password once if none is supplied. `/api/signup` now always creates `student` accounts (teacher/admin roles are appointed by an admin or school admin). The signup form no longer offers a role selector.
- **Forced password reset is enforced server-side.** Users with `must_reset` can only call `/api/password`, `/api/logout`, `/api/state`, `/api/events`, `/api/profile`; all other endpoints return 403. Login returns `must_reset` and the client redirects to Settings.
- **Notification injection fixed.** `applyOps` requires `r.user_id === u` for `notes` (both create and edit), and sanitises `type`, `message` and `link`.
- **SSE authentication fixed.** The bearer token was removed from the EventSource URL. Login sets an `HttpOnly; SameSite=Strict` cookie scoped to `/api/events`; query-string tokens are rejected. Streams are capped (5/user, 20/IP) and revalidated every 25s.
- **Real logout.** New `POST /api/logout` deletes the current token and clears the cookie. `/api/password` and suspension revoke **all** tokens and close the user's live streams.
- **Hashed tokens.** Tokens are stored as SHA-256 keys; legacy plaintext token keys are hashed on first load.
- **Rate limits.** Login is limited per IP (30/10min) and per account (10/10min); generic API limit reduced to 300/min/IP. All maps use TTL pruning.
- **Server-graded timed exams.** `/api/quiz/start` returns questions without answers; `/api/quiz/submit` grades from the server answer key, persists the attempt and never trusts a client score. `play()` sends answers, which the server re-grades. Review attempts are marked `practice: true` and do not award points.
- **Persistent exam sessions.** Exam/quiz sessions are stored in the server-only `exams` collection and survive restarts; `EXAM_SCALE` is ignored in production.
- **Safer test hook.** `/api/_test/day` requires `JEKPE_TEST`, non-production mode and a loopback address.
- **Hardened responses.** Generic 500 messages with server-side request IDs; security headers and `Cache-Control: no-store` on all responses; HSTS when HTTPS is detected; path confinement via `path.relative`.
- **Mailer SSRF guard.** Provider URLs must be http(s) and redirects are disabled; response bodies no longer leak into stored error text.
- **Container hardening.** Compose uses required secrets, non-root image, restart policy, resource limits and log rotation.
- **Offline mode.** Starts automatically when `index.html` is opened directly (`file://`) or no server answers — no blocking confirm and no "Server unavailable" dead end. Uses PBKDF2 (120k iterations, per-user salt), binds identity to a local session token, strips local secrets from state, and seeds demo accounts (`demo@jekpe.local` / `Demo1234!`, `teacher@jekpe.local` / `Teacher123!`) so the dashboard is immediately usable. Manifest/PWA registration is skipped on `file://` to avoid load errors. Launchers now wait for `/healthz` before opening the browser.

### Correctness, performance and frontend
- Storage writes retry up to three times; `/healthz` reports `503` when persistence is down.
- Collision-resistant numeric IDs; secondary index for users maintained on signup/import.
- Resync now includes removed project/board members; SSE fan-out uses safe writes.
- Delivery jobs run in a bounded pool with one batched commit instead of 120ms per message.
- Notes pagination (100 most recent), chat history capped to 300 with scroll preservation, safe URL allowlist for session/notification links.
- Practice access guard for course quizzes, unbiased Fisher–Yates shuffle, correct first-question progress.
- Fixed dashboard group count/role label/avatar, invite link, CSV quoted-field parsing, announcement target, whiteboard text overflow, mathsolver `NaN`/prototype-key bugs, unescaped status classes and unhandled backup errors.
- Service worker now cleans only `jekpe-*` caches, uses a bumped version and caches only known static assets.

### Tests
- `npm test` runs `test/smoke.js`: startup/health, signup role enforcement, notification injection, logout revocation, admin bootstrap + must_reset, server-graded quiz flow.

## Web6 — V11 school-management records (web6_improved)

The attached V11 school system was integrated as **data-entry forms and server-side record mapping**; no second database or client-writable table was introduced. The Expo app is unchanged.

- **New page:** `#/school/manage` — "School records" with seven card-style tabs: Admission, Classes, Register, SBA scores, Report cards, Notices and School profile. Linked from the grouped Administration sidebar for `admin`, `school_admin` and `teacher` roles, and from the My School page.
- **Existing collections only:** admission → `users`, class/subject setup → `courses`, enrolment → `members`, attendance and SBA → `attempts`, report cards → `certificates`, notices → `notes`, school settings → `institutions`. No new DB tables or collections.
- **Hardened endpoints:** `/api/school/data|profile|student|class|enroll|attendance|assessment|report` validate and scope every write server-side; school admins are confined to their institution, teachers may record attendance/SBA but cannot create learners or classes, and platform admins choose an institution. Passwords are generated with `crypto` scrypt and shown once; V11's demo hashes/plaintext staff passwords were never imported.
- **V11 semantics preserved:** class levels KG1–SHS3 with their subject sets, 20-week register, Test 1–4 (25 marks) + Exam (100) combined 50/50, A–F grade scale (A ≥ 80), positions, remarks, report-card codes, admission numbers unique per school, and attendance/SBA upsert keys so re-saving updates rather than duplicates.
- **Offline parity:** `public/js/local.js` mirrors every new route in localStorage with the same record shapes and role checks. New offline demo accounts: `school@jekpe.local` / `School123!` and `admin@jekpe.local` / `Admin1234!`; an independent seed flag upgrades browsers seeded by older builds.
- **Tests:** `test/smoke.js` now creates an institution and school admin, resets the temporary password, exercises all seven endpoints, checks role/must_reset denial, duplicate admission numbers, attendance upsert, the 50/50 score and grade, and verifies every record in the existing JEKPE collections.

## Web7 — GitHub Pages / static-hosting preparation

- **GitHub-ready instructions:** added `GITHUB_PAGES.md`. Upload the **contents of `public/`** to the repository root (not the ZIP and not the parent folder); GitHub Pages then has a single root `index.html` and can publish normally.
- **No Jekyll interference:** added empty `.nojekyll` files at the repository root and inside `public/` so Pages serves the app files directly.
- **Accurate offline wording:** School records copy now switches between server and browser wording using `LOCAL`, so GitHub/offline users are not told data went to a server when it was saved in their browser only.
- **Cleaner static root redirect:** the root `index.html` was rewritten without corrupted characters and resolves `public/index.html` relative to the current URL, which works on custom domains and `username.github.io/repository/` project sites.
- **Duplicate-code audit:** scanned every top-level declaration in `public/js/*.js`; no duplicate global functions/constants were found. The only repeated filename is the intentional root redirect `index.html` plus the real app `public/index.html`.
- **Verified static behaviour:** served `public/` with no API backend; the app entered Offline mode, `school@jekpe.local` / `School123!` logged in, and all seven School records cards rendered.

## Still required (not pure code changes)

1. **Infrastructure:** terminate TLS at Nginx/Caddy with HSTS; real secret store; CDN; monitoring/alerting; scheduled encrypted backups with restore drills.
2. **Scale:** replace the in-memory authoritative store with direct indexed Postgres queries plus Redis/`LISTEN NOTIFY` fan-out before running more than one app instance. Pagination endpoints for full history. Enforce a single replica until then.
3. **Assurance:** load test to 10,000 concurrent learners, penetration test, accessibility audit, and an integration test against live PostgreSQL (the adapter is still only emulated in this environment).
4. **Compliance/content:** Ghana Act 843 registration, parental/school consent for minors, retention policy, curriculum-aligned question banks, invigilation for high-stakes exams.
5. **Product roadmap:** course Q&A, weekly challenges, assignments/gradebook, past-question bank, flashcards, mentorship, teacher analytics — see `ENGAGEMENT.md`.
6. **Engineering hygiene:** migrate 20 global scripts to ES modules, add a build/lint step and shared `ExamPlayer`/`BadgeCatalog`, replace `filter: invert()` dark mode with CSS custom properties, add i18n.

> Note on the earlier review: the "inverted DM privacy" finding was a false positive. `follower_id === profileOwner && following_id === viewer` (and the server's `receiver_id + ':' + sender_id` key) correctly implement "only people I follow can message me"; that logic was left unchanged.
