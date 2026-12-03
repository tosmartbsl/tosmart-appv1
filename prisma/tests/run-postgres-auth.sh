#!/usr/bin/env bash
set -euo pipefail

: "${TEST_DATABASE_URL:?Set TEST_DATABASE_URL to a disposable local Tosmart PostgreSQL database.}"

validated_target="$(node -e '
  const url = new URL(process.env.TEST_DATABASE_URL)
  if (url.search || url.hash) {
    console.error("Refusing TEST_DATABASE_URL: query parameters and fragments are not allowed.")
    process.exit(2)
  }
  const hostname = url.hostname.replace(/^\[|\]$/g, "").toLowerCase()
  const database = decodeURIComponent(url.pathname.replace(/^\//, ""))
  if (!["postgres:", "postgresql:"].includes(url.protocol) || !["localhost", "127.0.0.1", "::1"].includes(hostname)) {
    console.error("Refusing TEST_DATABASE_URL: only a local loopback PostgreSQL host is allowed.")
    process.exit(2)
  }
  if (!/^tosmart_test_auth(?:_[a-z0-9]+)?$/i.test(database) || !url.username || !url.password) {
    console.error("Refusing TEST_DATABASE_URL: use credentials and database tosmart_test_auth (optionally with a suffix).")
    process.exit(2)
  }
  process.stdout.write(`${database}\n${decodeURIComponent(url.username)}\n`)
')"
mapfile -t db_parts <<< "$validated_target"
db_name="${db_parts[0]}"
db_user="${db_parts[1]}"

export DATABASE_URL="$TEST_DATABASE_URL"
export DATABASE_URL_UNPOOLED="$TEST_DATABASE_URL"
printf 'Disposable database target: %s on local host only\n' "$db_name"

if command -v psql >/dev/null 2>&1; then
  printf 'PostgreSQL version: '
  psql "$TEST_DATABASE_URL" -v ON_ERROR_STOP=1 -Atc 'SHOW server_version;'
elif [[ -n "${PG_TEST_CONTAINER:-}" ]] && docker inspect -f '{{.State.Running}}' "$PG_TEST_CONTAINER" 2>/dev/null | grep -qx true; then
  printf 'PostgreSQL version: '
  docker exec "$PG_TEST_CONTAINER" psql -U "$db_user" -d "$db_name" -v ON_ERROR_STOP=1 -Atc 'SHOW server_version;'
else
  echo 'psql is required locally, or set PG_TEST_CONTAINER to a running local PostgreSQL container.' >&2
  exit 2
fi

printf '\nApplying migrations to the disposable database...\n'
pnpm exec prisma migrate deploy
printf '\nChecking migration status...\n'
pnpm exec prisma migrate status
printf '\nRunning auth and rate-limiter integration tests...\n'
node --conditions=react-server --import tsx --test tests/integration/postgres-auth.test.ts
