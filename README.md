# Stacklist

Agile project and issue management, Jira-style.

**Status: milestone 1 — foundation.** The database, authentication and the toolchain
are complete and verified. Projects, issues, sprints, the board and reports are
specified but not yet built.

| Area | State |
| ---- | ----- |
| PostgreSQL 16 schema | done, verified against a live database |
| Seed data | done, deterministic, self-checking |
| Auth | done — 17 API tests, 18 unit tests |
| Health and readiness probes | done |
| Lint, typecheck, CI, Docker, Playwright, k6 | scaffolded and wired |
| Projects, issues, sprints, board, reports | not started |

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
npm run test:e2e  -w server      # 17 API tests against real PostgreSQL
npm run test:e2e                 # Playwright smoke tests
npm run test:k6                  # needs k6 installed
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
  src/common/                   RFC 9457 problem details
  src/health/                   /health, /ready
  scripts/postgres.mjs          local PostgreSQL 16 without Docker
client/
  src/api/                      fetch wrapper, single-flight token refresh
  src/auth/                     session context and route guard
  src/pages/                    sign-in and the authenticated shell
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
