# tosmart-g6-app

This is a [Next.js](https://nextjs.org) project bootstrapped with [v0](https://v0.app).

## Built with v0

This repository is linked to a [v0](https://v0.app) project. You can continue developing by visiting the link below -- start new chats to make changes, and v0 will push commits directly to this repo. Every merge to `main` will automatically deploy.

[Continue working on v0 →](https://v0.app/chat/projects/prj_KetEfkDAyibAecQo3eOYhE4ZIOPB)

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

## Prisma bootstrap and database environment

Install dependencies with pnpm:

```bash
pnpm install
```

Prisma Client is generated automatically after installation and before development/build. You can also generate it explicitly with `pnpm db:generate`. Generation creates the ignored `generated/prisma` output and does not connect to a database.

Copy `.env.example` to `.env.development.local` and configure both PostgreSQL URLs:

- `DATABASE_URL` is the pooled Neon connection used by application runtime.
- `DATABASE_URL_UNPOOLED` is the direct, non-pooler connection reserved for Prisma migrations.

`pnpm db:validate` checks the Prisma schema without opening a connection. `pnpm db:generate` generates client code without opening a connection. Migration commands (`pnpm db:migrate:create` and `pnpm db:migrate:deploy`) require a valid `DATABASE_URL_UNPOOLED`; they fail safely if it is missing or malformed and never fall back to `DATABASE_URL`. Schema-only commands use a local inert URL when no direct URL is configured.

## First Super Admin and login protection

There is no public account registration. Provision the first Super Admin from a trusted interactive terminal after the database schema and RBAC permission catalog are deployed:

```bash
pnpm admin:bootstrap -- --store-code TOKO01 --email admin@example.com
```

The command prompts for the password without echoing it; never pass the password as an argument or save it in shell history. The operation takes a PostgreSQL transaction-scoped advisory lock, verifies there is no active Super Admin, validates the active store and unique store email, hashes with the existing scrypt format, and assigns the `SUPER_ADMIN` system role all currently configured permissions. Re-running it is rejected once an active Super Admin exists.

Login attempts are tracked in PostgreSQL so all Vercel serverless instances share counters. The maximum is **10 attempts per store-code/email/IP combination** and **60 attempts per client IP** in a **15-minute window**; reaching either threshold locks that bucket for **15 minutes**. Scoping the identity bucket to the source IP prevents attempts from one source from locking the account for other users. The client IP is accepted only from Vercel's `x-vercel-forwarded-for` header; if it is missing or invalid, login fails closed with a temporary-unavailable response. Expired buckets are cleaned in serialized batches of at most 500 records, rather than deleting every expired row on each request. Bucket keys are HMAC-SHA256 values derived from the runtime database connection secret, so cleartext emails and IP addresses are not stored in the limiter table. The rate-limit migration must be applied before enabling this login handler in a deployed environment.

Run safe local checks with:

```bash
pnpm db:generate
pnpm db:validate
pnpm test:unit
pnpm exec tsc --noEmit
pnpm build
```

Generation writes generated client files, validation checks schema configuration, and migrations execute database changes using the direct URL. `pnpm test:postgres` runs auth and rate-limiter integration tests only after validating that `TEST_DATABASE_URL` targets a local loopback database named `tosmart_test_auth` (optionally suffixed); it applies migrations to that disposable database and does not drop it. The runner requires local `psql` or a running local PostgreSQL container. Do not run migrations against production as part of local validation.

## Stock ledger source immutability

After a typed source link is recorded, its source item and relevant parent-document facts are immutable at the PostgreSQL layer. `stock_ledger` and typed source links are append-only; corrections must use a new business document with a valid typed source link and a compensating ledger entry. Permitted lifecycle exceptions are the sale return accumulator, sale fulfillment status, received quantity on a purchase-order item, and the transfer transition from `DISPATCHED` to `RECEIVED`.

The database integration suite is `prisma/tests/ledger-source-immutability.sql`. Run it only against a disposable local database named `tosmart_test` or `tosmart_test_<suffix>` with a loopback host, using `bash prisma/tests/run-postgres-ledger-integrity.sh`. Set `TEST_DATABASE_URL` to that local database URL; if `psql` is available only inside Docker, set `PG_TEST_CONTAINER` to the running local container name. The runner rejects non-local hosts and does not reset or drop databases.

## Learn More

To learn more, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.
- [v0 Documentation](https://v0.app/docs) - learn about v0 and how to use it.
