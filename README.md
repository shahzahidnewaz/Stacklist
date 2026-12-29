# Stacklist

Agile project and issue management, Jira-style.

**Status: milestone 4 — collaboration and reporting.** Everything in the specification
is implemented and verified.

| Area | State |
| ---- | ----- |
| PostgreSQL 16 schema | done, verified against a live database |
| Seed data | done, deterministic, self-checking |
| Auth | done, including enforced first-login password reset |
| Projects, membership, and the Developer/QA member function | done |
| Issues: create, edit, workflow, backlog ranking, search | done |
| Sprints: plan, start, close, scope change, history | done |
| Board: four columns, drag and drop, filters, 5-second refresh | done |
| Comments, activity history, bug-to-story links | done |
| Burndown, sprint report, dashboard, workload | done |
| Health and readiness probes | done |
| Lint, typecheck, CI, Docker, Playwright, k6 | wired |

Read [`docs/DECISIONS.md`](docs/DECISIONS.md) for the design decisions and known
limitations.

---

## Prerequisites

- Node.js 20+ (developed on 22)
- **Either** Docker, **or** nothing — the local database runs from npm binaries

---

## Setup

```bash
npm install
cp .env.example .env
cp .env.example server/.env
```

Replace both `JWT_*_SECRET` values in each file with output from:

```bash
openssl rand -hex 32
```

### Start the database

With Docker:

```bash
docker compose up -d postgres
```

Without Docker (Windows, macOS, Linux) — a real PostgreSQL 16 from npm binaries:

```bash
npm run db:start
```

It creates a cluster in `server/.pgdata` and two roles: `stacklist_owner`, which runs
migrations, and `stacklist_app`, the runtime role, which owns nothing so the audit log
cannot be tampered with.

### Migrate and seed

```bash
npm run db:migrate
npm run db:seed
```

Seeding prints the dataset summary and a self-check. All seeded accounts share the
password **`Stacklist2026`**.

| Email | Role |
| ----- | ---- |
| `admin@stacklist.local` | Admin |
| `rahim@stacklist.local` | Project manager (ECOM) |
| `sadia@stacklist.local` | Project manager (HRMS) |
| `karim@stacklist.local`, `hasan@stacklist.local`, `nila@stacklist.local`, `tomal@stacklist.local`, … | Team members |

### Run

```bash
npm run dev:server    # API on http://localhost:3000/api/v1
npm run dev:client    # SPA on http://localhost:5173
```

- API docs: <http://localhost:3000/api/docs>
- Health: <http://localhost:3000/api/v1/health> and `/ready`

---

## Testing

```bash
npm run test:unit -w server      # 18 unit tests
npm run test:e2e  -w server      # 134 API tests against real PostgreSQL
npm run test:e2e                 # 15 Playwright browser tests
npm run test:k6                  # needs k6 installed

For a performance run that matches the stated data scale, generate the fixture first:

```bash
cd server && npx tsx prisma/seed-scale.ts && cd ..
NODE_ENV=production npm run start -w server   # the dev log level skews the figures
K6_SPRINT_ID=<id> npm run test:k6
```
```

From `server/`, `npx tsx prisma/verify-schema.ts` asserts the constraints Prisma cannot
express: the two partial unique indexes, the story-point `CHECK`, and that PostgreSQL
itself refuses `UPDATE` and `DELETE` on `activities`.

---

## Layout

```
server/
  prisma/schema.prisma          one model per table
  prisma/migrations/            hand-written SQL (CHECKs, partial indexes, grants)
  prisma/seed.ts                deterministic dataset + self-check
  prisma/verify-schema.ts       constraint proof against a live database
  src/auth/                     authentication and user administration
  src/common/                   RFC 9457 problem details, DTO transforms
  src/projects/                 project CRUD and membership
  src/issues/                   issue lifecycle, optimistic locking, ranking, search
  src/sprints/                  sprint planning, lifecycle, board
  src/comments/                 comment thread with the edit window
  src/activity/                 append-only change history
  src/links/                    bug-to-story links
  src/reports/                  burndown, sprint report, dashboard, workload
  prisma/seed-scale.ts          ten projects of 1,000 issues for performance runs
  src/health/                   /health, /ready
  scripts/postgres.mjs          local PostgreSQL 16 without Docker
client/
  src/api/                      fetch wrapper, token refresh, typed hooks
  src/auth/                     session context with reload restore, route guard
  src/pages/                    sign-in, projects, backlog, issue detail, board,
                                sprints, sprint report, dashboard
tests/
  playwright/                   smoke tests
  k6/                           performance suite
docs/DECISIONS.md               design decisions and known limitations
```

---

## Notes

- The refresh token is delivered as an HttpOnly, `SameSite=Strict` cookie and never
  appears in a response body.
- Error responses use RFC 9457 Problem Details with a stable `code` field.
- `npm run db:stop` shuts the local cluster down.
