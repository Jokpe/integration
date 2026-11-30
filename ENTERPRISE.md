# JEKPE — path to a national platform for Ghana's SHS and tertiary institutions

## What is built now (foundation)
- Roles: student, teacher/lecturer, platform admin (first account, or the email in ADMIN_EMAIL, becomes admin; nobody can self-assign admin)
- Admin console: platform analytics (growth, levels, top institutions, activity), user search, role changes, suspend/reinstate, announcements to everyone / an institution / a level / a course, audit log, data backup export
- Teachers/lecturers can announce to the courses they belong to
- Ghana-oriented onboarding: SHS and tertiary levels, institution suggestions, WASSCE-style SHS subject suggestions
- Installable, low-data friendly web app (PWA) with cached pages
- Server hardening: scrypt password hashing, login throttling, request rate limiting, per-user data visibility, change authorization, security headers, health check (/healthz), Dockerfile

## Added in v3
- **Storage layer** with a PostgreSQL adapter (`store.js`), schema, Docker Compose, batched transactional writes, indexed in-memory lookups.
- **Live updates by per-user deltas** instead of "everyone reloads": ~576x less data per update in our test (140 bytes vs 80 KB with 500 messages), with sequence numbers and automatic resync.
- **Verified institutions**: institution records with join codes, school administrators scoped to their own institution, CSV bulk import with temporary passwords and forced first-login password change, verified badges.
- Not yet verified against a live PostgreSQL server in our test environment (the adapter was exercised through an emulated driver): run `docker compose up --build` and the checks in README before relying on it.

## Added in v3.1 (hardening)
- Admin is bootstrapped from environment variables; signup can no longer self-assign teacher/admin roles; temporary passwords are enforced server-side.
- Timed exams are graded on the server with answer keys never sent to the browser; practice attempts are re-graded from the server key.
- SSE uses an HttpOnly cookie (no token in URLs) with connection caps and revocation; tokens are hashed and logout is real.
- `/api/sync` blocks notification injection; rate limits are per-IP + per-account; exam sessions and failed-write handling are durable; container uses secrets and a non-root user. See `CHANGES.md`.

## What a national rollout still needs (priority order)
1. **Scale the data layer further.** PostgreSQL storage and delta updates are in. Next: query PostgreSQL directly with proper tables/indexes instead of holding everything in memory (needed once data outgrows one server's RAM), run several app instances behind a load balancer with Redis (or Postgres LISTEN/NOTIFY) to fan out live events between instances, paginate old messages, daily encrypted backups, and load-test (target 10,000+ concurrent learners).
2. **Hosting & security.** HTTPS everywhere, a reverse proxy (Nginx/Caddy), secrets in environment variables, a CDN for static files, monitoring and alerts, penetration test before launch. Host close to users (e.g. a region with low latency to Ghana).
3. **Institution onboarding (next steps).** Verified records, school admins and CSV import are in. Still needed: a verification process for new institutions (documents/callback by your team), email delivery of credentials instead of copy-and-share, student-ID or school-email verification, class/arm/year groups, school-level reports, and an approval step for teacher accounts.
4. **Child safety and compliance.** Many SHS students are under 18: parental/school consent, content moderation and reporting tools, safeguarding policy, message retention rules. Ghana's Data Protection Act, 2012 (Act 843) applies — register with the Data Protection Commission and get legal advice before collecting student data.
5. **Curriculum content.** Partner with teachers to build question banks aligned to the SHS curriculum and WASSCE past-question styles, tertiary course outlines, and timed mock exams with more question types (true/false, short answer, numeric).
6. **Reach and access.** Data-light mode, SMS/WhatsApp notifications, USSD or low-end-phone support, offline sync of read-only content, local languages for navigation.
7. **Sustainability.** Subscription or institutional licences, mobile-money (MTN MoMo, Telecel Cash, AirtelTigo Money) payments, usage reports for schools, ministry/GES/GTEC-facing dashboards.
8. **Engineering practice.** Automated tests in CI, staging environment, error tracking, accessibility review, load testing (target: simulate 10,000+ concurrent learners).

## Suggested phases
- Phase 1 (pilot, 2–5 schools): current app + verified school accounts, backups, HTTPS hosting.
- Phase 2 (regional): PostgreSQL + WebSockets, bulk onboarding, moderation, teacher tools (assignments, grading).
- Phase 3 (national): multi-tenant school admin, curriculum libraries, payments, analytics for education authorities.
