#!/usr/bin/env bash
set -euo pipefail

: "${TEST_DATABASE_URL:?Set TEST_DATABASE_URL to a disposable local Tosmart database.}"

readarray -t db_parts < <(node -e '
  const url = new URL(process.env.TEST_DATABASE_URL)
  const db = decodeURIComponent(url.pathname.replace(/^\//, ""))
  if (!["localhost", "127.0.0.1", "::1"].includes(url.hostname)) {
    console.error("Refusing non-local TEST_DATABASE_URL host:", url.hostname)
    process.exit(2)
  }
  if (!/^tosmart_test(?:_[a-z0-9]+)?$/i.test(db)) {
    console.error("Refusing database name; expected tosmart_test or tosmart_test_<suffix>")
    process.exit(2)
  }
  process.stdout.write(`${db}\n${decodeURIComponent(url.username)}\n`)
')
db_name="${db_parts[0]}"
db_user="${db_parts[1]}"

export DATABASE_URL="$TEST_DATABASE_URL"
export DATABASE_URL_UNPOOLED="$TEST_DATABASE_URL"

printf 'Target database: %s on local host only\n' "$db_name"
printf 'PostgreSQL version: '
if command -v psql >/dev/null 2>&1; then
  psql "$TEST_DATABASE_URL" -v ON_ERROR_STOP=1 -Atc 'SHOW server_version;'
elif [[ -n "${PG_TEST_CONTAINER:-}" ]] && docker inspect -f '{{.State.Running}}' "$PG_TEST_CONTAINER" 2>/dev/null | grep -qx true; then
  docker exec "$PG_TEST_CONTAINER" psql -U "$db_user" -d "$db_name" -v ON_ERROR_STOP=1 -Atc 'SHOW server_version;'
else
  echo 'psql is required locally, or set PG_TEST_CONTAINER to a running local PostgreSQL container.' >&2
  exit 2
fi

psql_run() {
  if command -v psql >/dev/null 2>&1; then
    psql "$TEST_DATABASE_URL" -v ON_ERROR_STOP=1 "$@"
  else
    docker exec -i "$PG_TEST_CONTAINER" psql -U "$db_user" -d "$db_name" -v ON_ERROR_STOP=1 "$@"
  fi
}

printf '\nApplying migrations to the disposable database...\n'
pnpm exec prisma migrate deploy
printf '\nRe-running deploy to verify applied migrations are a no-op...\n'
pnpm exec prisma migrate deploy
pnpm exec prisma migrate status

printf '\nRunning database integrity assertions...\n'
if command -v psql >/dev/null 2>&1; then
  psql_run -f prisma/tests/ledger-source-immutability.sql
else
  docker exec -i "$PG_TEST_CONTAINER" psql -U "$db_user" -d "$db_name" -v ON_ERROR_STOP=1 < prisma/tests/ledger-source-immutability.sql
fi

printf '\nTesting link-insert/update race serialization...\n'
psql_run -c "BEGIN;
INSERT INTO stock_ledger (id, store_id, product_id, warehouse_id, quantity_delta, movement_type, unit_cost_snapshot, created_by_user_id)
VALUES ('10000000-0000-0000-0000-000000000050', '10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000005', '10000000-0000-0000-0000-000000000006', -1, 'SALE_OUT', 2, '10000000-0000-0000-0000-000000000002');
INSERT INTO ledger_sale_sources (ledger_id, store_id, sale_item_id, product_id)
VALUES ('10000000-0000-0000-0000-000000000050', '10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000020', '10000000-0000-0000-0000-000000000005');
SELECT pg_sleep(3);
COMMIT;" >/tmp/tosmart-ledger-race-writer.log 2>&1 &
writer_pid=$!
ready=false
for _ in $(seq 1 60); do
  if [[ "$(psql_run -Atc "SELECT count(*) FROM pg_stat_activity WHERE datname = current_database() AND query LIKE '%pg_sleep(3)%' AND state = 'active' AND pid <> pg_backend_pid();")" == "1" ]]; then
    ready=true
    break
  fi
  sleep 0.1
done
if [[ "$ready" != true ]]; then
  wait "$writer_pid" || true
  cat /tmp/tosmart-ledger-race-writer.log
  echo 'Could not observe the link transaction holding its source row lock.' >&2
  exit 1
fi
if psql_run -c "UPDATE sale_items SET quantity = 2 WHERE id = '10000000-0000-0000-0000-000000000020';" >/tmp/tosmart-ledger-race-update.log 2>&1; then
  wait "$writer_pid" || true
  echo 'FAIL: concurrent source update was not rejected.' >&2
  exit 1
else
  wait "$writer_pid"
  if ! grep -q 'immutable after a stock ledger source is recorded' /tmp/tosmart-ledger-race-update.log; then
    cat /tmp/tosmart-ledger-race-update.log
    echo 'Concurrent update failed for an unexpected reason.' >&2
    exit 1
  fi
  cat /tmp/tosmart-ledger-race-update.log
  echo 'PASS: concurrent update waited for source-link commit and was then rejected.'
fi

printf '\nAll local PostgreSQL ledger integrity tests passed.\n'
