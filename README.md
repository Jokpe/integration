# JEKPE — student collaboration platform

## v3.1 hardening changes (see `CHANGES.md`)

This build fixes the security and integrity issues found in the v3 review. **Before deploying, read `CHANGES.md` for the full list and for the items that still require infrastructure or organisational work** (HTTPS proxy, real DB queries/pub-sub, load testing, compliance, pen test).

- The platform admin is created at startup from `ADMIN_EMAIL`/`ADMIN_PASSWORD`; signup can no longer grant admin or teacher roles.
- Timed exams are started and graded on the server; the browser never receives the answer key. Practice attempts are re-graded from the server's answer key.
- SSE live updates authenticate with an `HttpOnly` cookie, never a token in the URL; logout/password change/suspension revoke tokens **and** close live streams.
- `/api/sync` no longer allows notifications to be injected into another user's inbox; privileged collections remain server-only.
- Rate limiting is per-IP **and** per-account with TTL cleanup; tokens are stored as SHA-256 hashes; expired/revoked sessions are checked every 25s.
- Offline mode now starts automatically (no server and no prompt needed), seeds two demo accounts, uses PBKDF2 for local passwords and binds identity to a local session token.
- Storage failures are retried and surfaced through `/healthz`; exam sessions are persisted; IDs are collision-resistant.
- Docker now uses secrets instead of a hardcoded database password and runs as non-root.
- `npm test` runs a zero-dependency backend regression suite.

## Quick start (no server / no internet needed)
- **Double-click `index.html`** (or `public/index.html`). The full UI opens immediately in **offline mode** — no prompt, no "Server unavailable" screen. Data is kept in this browser only.
- Demo logins on first open: **demo@jekpe.local / Demo1234!** (student) and **teacher@jekpe.local / Teacher123!** (teacher). You can also create your own account on the signup page.
- Shared online version: double-click `start-windows.bat` (or run `./start-mac-linux.sh`). It starts the server, waits until it is ready, then opens http://localhost:3000.
- Offline and online data are separate; offline mode is for trying the app on one computer.
- If Node.js is not installed, `start-windows.bat` opens the offline version automatically.

## Run it manually
1. Install Node.js 18+ (https://nodejs.org). No other packages are needed.
2. In this folder run:  node server.js
3. Open http://localhost:3000 (use two browser tabs, or two devices on the same network, to test as two students)

Data is saved in data/db.json (created automatically). Set PORT=8080 or DATA_DIR=/path to change the port or storage folder.

## Structure
- server.js — backend: static files, REST API (signup, login, state, sync), live updates (SSE), JSON-file storage, access rules
- public/index.html — single page that loads the scripts
- public/js/core.js — data layer (local cache synced with the server), helpers, page shell and nav
- public/js/auth.js — landing page, sign up, log in
- public/js/dashboard.js — dashboard, points, badges, leaderboard
- public/js/courses.js, chat.js, projects.js, sessions.js — courses, chats, project groups, study sessions
- public/js/practice.js — quizzes, quiz builder, untimed practice and timed exams
- public/js/mathsolver.js, whiteboard.js — math engine; whiteboard (draw, type, solve, graph)
- public/js/notifications.js, router.js — notifications; routes and startup (loads last)
- public/css/ — original stylesheets plus enhance.css

## How the backend works
- Passwords are hashed with scrypt on the server. Login returns a token (7 days) kept per browser tab.
- The browser keeps a local copy of the data you may see and sends only changes to /api/sync.
- The server checks each change (you can only send as yourself and only touch courses, projects and boards you belong to) and pushes a live update to everyone.
- Private messages, notifications, projects, boards and sessions are only sent to the people they belong to.

## Before putting it on the internet
Serve over HTTPS (Nginx or Caddy), replace the JSON file with a real database, and consider hiding other students' emails (currently visible to logged-in users so project invites by email work).

## Roles and admin
The first account created becomes the platform admin (or set ADMIN_EMAIL=you@school.edu.gh before first start to choose). Admins see a 🛡 Admin link: analytics, user management, announcements, audit log, backup. Teachers/lecturers can announce to their courses. See ENTERPRISE.md for the national-rollout roadmap and Dockerfile for container deployment.

## Database: JSON file or PostgreSQL
- Default (no setup): data in `data/db.json`.
- PostgreSQL: `npm install` (installs the `pg` driver), then start with `DATABASE_URL=postgres://user:pass@host:5432/dbname node server.js`. The table is created automatically (see `schema.sql`). Add `PGSSL=require` for managed databases that need TLS.
- Docker: `docker compose up --build` starts the app together with PostgreSQL.
- How it works: the server keeps the working data in memory for speed and writes every change to the database in one transaction (write-through). It is a single-instance design; see ENTERPRISE.md for scaling beyond that.
- `GET /healthz` shows which storage is active and how many clients are connected.

## Live updates
Each connected user receives only small, private "deltas" for records they are allowed to see (a new message is ~140 bytes instead of re-downloading everything). A full reload happens only after a reconnect, a missed event, or when access changes (for example, joining a course).

## Verified institutions and school administrators
1. Platform admin: Admin console → Verified institutions → create the institution and its school administrator (name + email). A join code is generated and a temporary password is shown once for a new administrator.
2. School administrator: logs in, is asked to choose a new password, then uses 🏫 My School to: share/regenerate the join code, bulk-import students and teachers from CSV (`name,email,role,programme,year`) and download their temporary credentials, announce to the institution, and suspend/reinstate or change the role of their own members.
3. Students: enter the institution code at sign-up to be marked ✔ Verified and linked to the school (no code = ordinary unverified account).

## Sidebar, profiles, network and achievements
- **Sidebar menu** (collapsible; slides in from the ☰ button on phones) groups everything: Learn · Connect · Me · Administration (admins and school admins only). The top bar has people search, notifications and your avatar.
- **Profiles** (`#/profile/ID`): avatar, role, verified badge, school, programme, bio, interests, courses, badges, top quiz results, followers/following, and Follow / Message buttons.
- **Following**: follow classmates and teachers from People or any profile. **My Network** shows the achievements of people you follow, how they earned them, and a link to try it yourself.
- **Achievements** (`#/achievements`): level, earned badges, and progress toward locked ones. Badges and levels are awarded by the server, so they cannot be faked, and your followers are notified.
- **Settings** (`#/settings`): edit profile and avatar; privacy (hide achievements, who can message you, follow notifications); text size and sidebar (this device); change password; sign out of all devices; role-specific shortcuts for admins, school admins and teachers.
- Offline (no-server) mode keeps the sidebar and basic profiles but cannot award badges or save profile changes; those need the server.

## Email and SMS delivery of credentials
- When a school administrator imports students/teachers (CSV `name,email,role,programme,year,phone`) they can tick "Email each person their login" and "Also send an SMS". New school administrators created by the platform admin are emailed automatically. "✉ Resend login" issues a fresh temporary password to members who have not signed in yet.
- Delivery uses providers chosen with environment variables (see `.env.example`): `console` (default: records only), `resend` (email), `arkesel` (SMS), or `webhook` (post JSON to your own gateway, so any local vendor can be connected). Ghana phone numbers such as `0244123456` are converted to `233244123456`.
- Passwords are never stored in the outbox. The admin console and the school page show each message's status (sent / failed / skipped / recorded).
- The Resend and Arkesel adapters follow those services' public APIs and were tested here against a mock gateway only — send yourself a test message before relying on them.

## Safety: reporting, blocking, moderation
- Anyone can **report** a message (Report link under it) or a person (profile → 🚩 Report), and **block** people (profile → Block). Blocked people cannot message or follow you, you do not see their messages, and the block list is private (Settings → Blocked people).
- **Moderators** (platform admins; school admins for their own institution) use 🚩 Moderation: dismiss, warn, delete a message, suspend a user, or resolve — with a note. Reporters are told the outcome and every action is in the audit log. A spam guard limits message bursts.

## Certificates
- **Issued by people:** teachers/lecturers (to members of their courses), school admins (to their institution) and platform admins (anyone) use Certificates → Issue certificates (completion, excellence, participation, other).
- **Certified exams:** teachers and admins can mark a timed quiz as a certified exam with a pass mark. Questions are sent without answers; the **server** times and grades each attempt (3 per day) and issues the certificate automatically on a pass — scores cannot be faked from the browser.
- Each certificate has a printable design (Print / Save as PDF), a unique code, and a public check page (`#/verify/CODE`) that works without logging in. Issuers can revoke certificates.
- Not included: invigilation. The platform cannot stop someone else sitting an exam for a student, so use certified exams for low-to-medium stakes and combine with supervision where it matters.

## Dark mode
Settings → Appearance → Theme (match device / light / dark). It is applied by inverting the colours of the whole page while keeping photos, avatars, the whiteboard and certificates in their true colours, so a few shades may look slightly different from the light theme.

## Daily goals, streaks and reminders
- **Daily goal** (1, 3, 5 or 10 activities — set in Settings): answering quizzes, chatting in a course, finishing a task, hosting a session and joining a course all count (each kind up to a daily cap, so spamming does not help). Progress is private.
- **Streak** = consecutive days on which the goal was reached. It is shown on the dashboard (with a 14-day calendar), in the sidebar, on profiles, and on a "Longest streaks" board. Badges: On Fire (3 days), Week Warrior (7), Unstoppable (30).
- The server records activity with its own clock (UTC, which is Ghana time), so streaks cannot be edited from the browser. Note that quiz attempts are still scored in the browser for practice quizzes, so only certified exams are fully tamper-proof.
- **Reminders**: between 5pm and 9pm (Ghana time) learners with a streak of 2+ days who have not reached their goal get an in-app notice; an hour before a study session starts, people who said they would join are reminded. Learners can opt in to email and SMS copies in Settings (uses the delivery providers above). Admins can run reminders manually from the admin console.
- Testing hook: with `JEKPE_TEST=1` the server accepts `POST /api/_test/day` to simulate other dates. Never set this in production.

## Weak-topic practice (🎯 Weak Spots)
- **Topics:** every quiz question has a topic — the built-in quizzes have topics already; in the quiz builder each question has an optional "Topic" box (if left empty, the course name is used).
- **Memory:** each time a learner answers a practice question (normal quiz, untimed or timed exam without certification, or a review) JEKPE remembers whether they got it right. This history is private to the learner (the server accepts and shows it only to its owner) and can be reset from the Weak Spots page.
- **Spaced repetition:** missed questions return the next day; correct ones return after 2, 4, 8 and 16 days (Leitner boxes).
- **Weak Spots page:** topic accuracy bars with Weak / Getting there / Strong labels, "Practise →" for any topic, the questions missed most, and today's review.
- **Daily review (up to 10 questions):** due questions first, then the weakest, topped up with unseen questions so new learners can start straight away. Options are shuffled; each answer shows an explanation; a topic breakdown follows. A review counts as a practice attempt, so it counts toward the daily goal and streak and earns points. The dashboard goal card shows "N questions due for review" with a Start button.
- **Certified exams are excluded** from practice (their answers are never sent to learners).
- Practice outcomes are reported by the browser, which is fine for personal study but not for grades — use certified exams when results must be trustworthy. The page also works in offline (no-server) mode, with history stored in the browser.
