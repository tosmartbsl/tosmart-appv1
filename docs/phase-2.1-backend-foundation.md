# Tosmart Phase 2.1 — Backend Foundation

## Scope

This phase establishes a server-side API and Prisma foundation for Tosmart POS using Next.js App Router, Prisma ORM 7, and Neon PostgreSQL. It does not add authentication, authorization, business endpoints, or database changes.

## Backend structure

```text
app/api/
  health/route.ts          # Availability endpoint; does not query the database
lib/
  api/
    errors.ts              # Safe, typed API errors
    response.ts            # JSON envelopes and centralized error handling
    validation.ts          # Zod JSON request-body validation
  db/
    prisma.ts              # Lazy, server-only Prisma Client singleton
prisma/
  schema.prisma            # Existing Phase 1 schema; unchanged
  migrations/              # Existing Phase 1 migrations; unchanged
```

## Prisma Client

`lib/db/prisma.ts` imports `server-only`, constructs the Prisma 7 PostgreSQL driver adapter lazily, and caches one client on `globalThis` so Next.js development hot reload does not create duplicate clients. The adapter uses the pooled `DATABASE_URL` and limits its local pool to one connection. The module does not call `$connect()`; a connection is opened only when a future server-side operation performs a query. Do not import this module from Client Components.

The schema keeps its existing `prisma-client` generator and output at `generated/prisma`. Prisma 7 reads CLI connection settings from `prisma.config.ts`, not a `directUrl` property in the schema.

## Neon connection setup

Use the same environment variable names already established by the project:

| Variable | Use |
| --- | --- |
| `DATABASE_URL` | Pooled Neon connection for server-side application runtime. Use the Neon hostname containing `-pooler`. |
| `DATABASE_URL_UNPOOLED` | Direct, unpooled connection for Prisma CLI operations. Use the non-pooler hostname. |

Both values are server-only. Never prefix them with `NEXT_PUBLIC_`, commit real connection strings, or return them in API responses. `.env.example` contains placeholders only. In local development, place real values in `.env.development.local`; configure deployment variables through the project environment settings. This phase does not change any Vercel environment variables.

The existing `prisma.config.ts` selects `DATABASE_URL_UNPOOLED` for CLI operations and falls back to `DATABASE_URL` when the direct URL is absent. Prisma Client runtime uses only `DATABASE_URL`.

## API foundation

`GET /api/health` returns a minimal availability response and never initializes Prisma:

```json
{
  "ok": true,
  "data": {
    "status": "ok",
    "service": "tosmart-api"
  }
}
```

API responses use `{ ok, data }` or `{ ok, error: { code, message } }` envelopes and set `Cache-Control: no-store`. `handleApiRequest` maps known `ApiError` instances to their declared status and message; unexpected errors become a generic `500` response without stack traces or internal details. `parseJsonBody` uses Zod and returns safe `400` errors for malformed or invalid bodies.

## Local development and safe checks

Install dependencies and run the application with the existing pnpm setup:

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Safe schema/client checks, which do not connect to Neon, are:

```sh
pnpm db:validate
pnpm db:generate
pnpm test:unit
pnpm exec tsc --noEmit
pnpm build
```

Do not run Prisma migrations, database push/pull, seeds, or SQL scripts as part of Phase 2.1. `/api/health` can be checked without database credentials or a database connection.

## Security considerations

- Prisma and database URLs stay in server-only code and server environment variables.
- The health route reports application availability only; it does not expose configuration or database status.
- API failures never include stack traces or raw unexpected exception messages.
- Validate request bodies with Zod before adding future business operations.
- Authentication, session management, and RBAC are not implemented in this phase; do not treat the current frontend as an authorization boundary.

## Phase 2.1 status and Phase 2.2 boundary

Implemented in this phase: a lazy Prisma singleton, Prisma 7 pooled/direct URL configuration, reusable API response/error/validation utilities, a database-independent health endpoint, and this technical document.

Deferred to Phase 2.2: authentication, authorization/RBAC, user management, business APIs, transactions and inventory posting, and any database schema or migration work. Proceed only after explicit approval. No remote database operation is part of Phase 2.1.
