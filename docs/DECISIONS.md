# Design decisions

Why the foundation is built the way it is, and what is deliberately not done yet.

---

## 1. Additions

### 1.1 `refresh_tokens` table

The data model defines ten tables and none of them stores refresh tokens, yet the
security requirements call for a 7-day refresh token that is rotated, stored hashed,
and revoked immediately when an account is deactivated.

**We added** a `refresh_tokens` table (`id`, `user_id`, `token_hash`, `issued_at`,
`expires_at`, `revoked_at`, `replaced_by`).

**Why:** neither "stored hashed" nor "revoked at once" can be satisfied without
server-side state. The alternative — a stateless refresh JWT — cannot be revoked before
it expires. This table is the minimum that makes both requirements enforceable.

### 1.2 Two database roles

The audit log must be append-only, enforced by database grants rather than application
code.

**We use** two roles rather than one:

| Role              | Owns the tables | Used by                     |
| ----------------- | --------------- | --------------------------- |
| `stacklist_owner` | yes             | `prisma migrate`, the seed  |
| `stacklist_app`   | no              | the running API             |

**Why:** PostgreSQL lets a table's owner bypass its own grants, so a `REVOKE` against
the owner is a no-op. If the API connected as the owner, the append-only rule would be
unenforceable, and `verify-schema.ts` demonstrates this. Splitting the roles is what
makes "the database refuses tampering" true rather than aspirational.

---

## 2. Deliberate choices

### 2.1 No `ON DELETE CASCADE`

Foreign keys are declared with bare `REFERENCES`, which means `NO ACTION` on both
delete and update. There is no cascade anywhere, and whether an issue can ever be
deleted — and by whom — is still an open product question.

Prisma defaults `onUpdate` to `Cascade`, so `schema.prisma` states `onDelete: NoAction,
onUpdate: NoAction` on every relation to match. Consequences:

- Deleting a referenced row fails loudly instead of silently destroying history.
- Deleting a project requires deleting its issues, sprints, members and activity first.
- The seed truncates with one `TRUNCATE ... CASCADE` statement for speed.

**Exception:** `refresh_tokens.user_id` uses `ON DELETE CASCADE`, because a refresh
token has no meaning without its user and the table is ours rather than part of the
shared data model.

### 2.2 Hand-written migration SQL

`server/prisma/migrations/20261101000000_init/migration.sql` is written by hand rather
than generated. Prisma cannot express:

- `CHECK` constraints (issue keys, story points, sprint length, comment length)
- partial unique indexes (`one_active_sprint`, `one_open_sprint_per_issue`)
- expression indexes (`projects_key_ci`, the GIN index on `to_tsvector`)
- role grants

`prisma migrate diff` reports **no drift** between `schema.prisma` and the database, so
the two describe the same shape.

### 2.3 Issue keys are allocated atomically

`POST /projects/{key}/issues` allocates the next number with a single
`UPDATE projects SET next_issue_number = next_issue_number + 1 ... RETURNING`, inside
the same transaction that inserts the issue. A read-then-write would let two concurrent
requests pick the same number and collide on the `(project_id, number)` unique
constraint; an API test fires 20 simultaneous creations and asserts 20 distinct
consecutive keys.

### 2.4 Version conflicts return the current issue

A `PATCH /issues/{key}` without `If-Match` is rejected with 428. When the version does
not match, the response is a 409 carrying the current issue and the list of fields that
differ, so the client can show what changed instead of only "conflict".

### 2.5 Backlog ranking is fractional

Reordering writes only the moved issue, taking the midpoint between its new neighbours,
so a drag never rewrites the whole backlog. `backlog_rank` is `NUMERIC(20,10)`, which
leaves room for repeated subdivision before a rebalance is needed.

### 2.6 Non-members get 404, never 403

A project or issue the caller is not a member of returns 404, so membership cannot be
probed by comparing responses. Administrators are not an exception: they administer
users, not client work, and see only projects they belong to.

### 2.7 Starting a sprint is a race-safe claim

`POST /sprints/{id}/start` freezes the commitment and claims the one-active-sprint slot
with a conditional `UPDATE ... WHERE status = 'PLANNED'`, guarded by the partial unique
index on `sprints (project_id) WHERE status = 'ACTIVE'`. When two managers start
different sprints at the same moment, exactly one update matches and the other gets
409 `ACTIVE_SPRINT_EXISTS`. A read-then-write would let both believe they succeeded.
An API test fires both starts concurrently and asserts one winner and one loser.

### 2.8 Backlog membership is the removal marker, not the open flag

An issue is out of the backlog while it has any sprint link with `removed_at IS NULL`.
After a sprint closes, Done issues stay in it for history with `is_open = false`, so
filtering on `is_open` would wrongly return them to the backlog. The backlog query and
the close logic both filter on `removed_at`.

### 2.9 Closing returns unfinished work above the backlog

Unfinished issues keep their status and are re-ranked above everything already in the
backlog, preserving their relative order. The spacing is sized from the current backlog
so the returned block cannot collide with existing ranks.

### 2.10 The burndown is reconstructed from history

Remaining points are computed from the `activities` status changes up to each day, not
from the current status of the issues. That is what makes reopening a Done issue raise
the remaining figure on the day it happened instead of silently rewriting the past.

### 2.11 A sprint report counts the whole sprint

Issues returned to the backlog at close are still part of the sprint, so the report
counts every link that was never removed. Filtering on the open flag would report only
what finished.

### 2.12 Refresh rotation distinguishes a race from a theft

Rotating a refresh token claims it with a conditional update, so two concurrent
refreshes cannot both succeed. Presenting an already-rotated token again is refused, but
the session is only destroyed when the replacement has itself been consumed — that is
what proves the token was stolen rather than duplicated by a second tab or a retry.
Revocation follows the rotation chain, so a stolen token cannot sign the user out of
their other devices.

### 2.13 Member function is per project

A `member_function` column on `project_members` records Developer or QA, defaulting to
Developer. Only a QA member may send an issue back from In Review or verify it as Done,
which is what makes the verification rule enforceable; a manager or admin may still do
so because they are accountable for the sprint. This is the only workflow role, and it
exists because developers and QA would otherwise share a single role that cannot express
the rule.

### 2.14 Assignment is restricted by role

A project manager or admin may assign anyone. A team member may assign only themselves,
so they can pick up work but cannot hand it to someone else.

### 2.15 Fixed key and sprint rules

- Project keys match `^[A-Z]{2,10}$` — letters only, no digits.
- A sprint runs exactly 14 days: `end_date = start_date + 13`, enforced by a `CHECK`.
- Story points are restricted to 1, 2, 3, 5, 8, 13, 21.

---

## 3. Seed data

`server/prisma/seed.ts` is deterministic — a seeded PRNG, fixed dates, no `Date.now()`
— so every run produces a byte-identical dataset and dashboard figures can be asserted
as constants. Verified by hashing four tables across two consecutive runs.

| Quantity        | Target              | Seeded                 |
| --------------- | ------------------- | ---------------------- |
| Administrators  | 1                   | 1                      |
| Project managers | 2                  | 2                      |
| Team members    | ~8                  | 8                      |
| Projects        | 2                   | 2                      |
| Issues          | ~150 (ECOM at 160)  | 200 (ECOM 160, HRMS 40) |

Fixed clock: nothing is dated after `2026-12-29T00:00:00Z`.

The script ends with a self-check that fails the run if any row is dated in the future,
if an issue joined a sprint before it existed, if an issue was marked Done before its
sprint started, or if the ECOM fixtures (160 issues, 16 committed points in the active
sprint) drift.

---

## 4. Known limitations

### 4.1 Login throttling is in-process

Two limits protect the login endpoint, both in memory:

- `LoginLockoutService` locks an account after 5 failed attempts in 15 minutes.
- `LoginRateLimitService` allows 10 login requests per minute per IP address, using a
  sliding window so a burst cannot straddle a boundary and briefly allow twice the
  limit. Both run alongside the account lockout, so one address cannot enumerate
  accounts even when each individual account stays under its own threshold.

This is correct for a single API instance, but **will not hold if the API is scaled
horizontally** — each instance would keep its own counters. Moving them to Redis or a
database table is required before adding a second instance.

The per-IP limit reads `req.ip`, which honours `X-Forwarded-For` only because
`trust proxy` is set to 1. Behind a load balancer that is correct; exposed directly to
the internet it would let a caller spoof their address, so the proxy must be trusted or
the limit bypassed.

### 4.2 The k6 suite runs on the nightly schedule only

`tests/k6/issues.js` runs against a live server and asserts the latency targets for the
board, transition, search and report endpoints. The CI performance job stands up its own
PostgreSQL, applies the migrations, loads the scale fixture, builds and starts the API,
then runs each scenario in isolation so that one scenario's load does not distort
another's measurement. It runs on the nightly schedule only, so a pull request can
regress latency without failing the build.

### 4.3 The latency targets are measured on a larger machine than the spec allows

The targets are stated for 2 vCPU and 4 GB with ten projects of 1,000 issues. The
measurement fixture matches the data scale — `server/prisma/seed-scale.ts` builds ten
projects of 1,000 issues each, with a 60-card active sprint for the board — but this
machine has 12 cores, so the CPU figure is more generous than the spec. A 2 vCPU runner
therefore cannot be assumed to meet the transition target: at 50 requests per second the
transition endpoint measured a p95 of 2.7 s on this machine under load, while at 2
requests per second it measured 68 ms, so the endpoint itself is fast and the shortfall
comes from concurrency on a single process.

Three real inefficiencies were found and fixed along the way:

- The issue list and search ran a membership subquery per row, which defeated the
  `(project_id, backlog_rank)` index and scanned every issue in the database. The
  project is now resolved once in a subquery so the index applies.
- Both endpoints issued a separate count query. A window function returns the total
  with the rows.
- The dashboard loaded every issue into memory to count it, and the workload view did
  the same. Both now aggregate in SQL.

Unloaded, the endpoints now measure: search 17 ms, board 26 ms, burndown 30 ms,
dashboard 129 ms. Under 100 virtual users the targets were still missed before these
fixes; see the k6 run recorded in the repository history for the measured figures.

### 4.4 The client keeps the access token in memory only

Session state is restored on reload by calling `/auth/refresh`, which reads the HttpOnly
cookie. A full page reload therefore costs one extra round trip, and a browser with
cookies disabled will be signed out on every reload. `window.__stacklistToken()` exposes
the current token so browser tests can drive the API through the app's own session.

### 4.5 A version conflict is re-applied, not merged

A 409 returns the current issue and the fields that differ. The issue screen and the
board both offer a one-click re-apply that retries the change against the new version.
They do not merge the two edits: if someone else changed the same field, re-applying
overwrites their value, which is the deliberate choice of whoever clicks.

### 4.6 Reopened work counts against the completion figure

A closed sprint freezes its completed points at close. Reopening an issue afterwards
raises the burndown, but the frozen `completed_points` on a closed sprint does not
change, because the report is a record of the review rather than a live view.

### 4.7 Dashboard workload ignores the member filter

The workload table lists every member of the selected projects so a manager can compare
them. Applying the member filter to it would defeat its purpose, so only the project,
sprint and type filters affect the other widgets.

Dragging a card sends its version as `If-Match`. If someone else moved it first the
server returns 409 and the board refetches, so the card snaps back to its real column.
The board does not attempt to merge the two moves.

---

## 5. Open product questions

Recorded here because they change design, not just configuration.

| Question | Proposed default | Impact |
| -------- | ---------------- | ------ |
| Developers and QA share the Team Member role, so "QA sends back" is unenforceable | Resolved: `member_function` on `project_members` (Developer, QA), used only for workflow checks | Done |
| Should non-overlapping edits merge? | Always report 409; UI re-applies on the new version | Conflict UI |
| Who may move an issue to Done, and who may reopen it? | Resolved: only a QA member verifies out of In Review; only PM and admin reopen a Done issue | Done |
| Can an issue be deleted, and by whom? | Unspecified | This is why there is no cascade |

---

## 6. Stack

| Layer | Choice |
| ----- | ------ |
| Backend | NestJS 10, Prisma 5, PostgreSQL 16 |
| Frontend | React 18, Vite, TanStack Query, React Router, dnd-kit, Recharts |
| Tests | Jest + Supertest (unit and API), Playwright (E2E), k6 (performance) |
| CI | GitHub Actions |
| Local database | `embedded-postgres` 16 — Docker is used in CI and production |
