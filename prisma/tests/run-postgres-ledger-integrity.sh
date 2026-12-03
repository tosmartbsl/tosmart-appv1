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

printf '\nPreparing isolated rows for concurrent link-insert tests...\n'
psql_run <<'SQL'
INSERT INTO sales (id, store_id, invoice_no, order_type, cashier_user_id, warehouse_id, sale_status, fulfillment_status, subtotal, total)
VALUES ('10000000-0000-0000-0000-000000000067', '10000000-0000-0000-0000-000000000001', 'INV-RACE-PARENT', 'TOSCO', '10000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000006', 'COMPLETED', 'WAITING', 10, 10);
INSERT INTO sale_items (id, store_id, sale_id, product_id, sku_snapshot, name_snapshot, quantity, unit_name_snapshot, unit_price, hpp_snapshot, line_total)
VALUES
 ('10000000-0000-0000-0000-000000000068', '10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000067', '10000000-0000-0000-0000-000000000005', 'RACE-SKU', 'Race sale item', 1, 'unit', 10, 2, 10),
 ('10000000-0000-0000-0000-000000000069', '10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000018', '10000000-0000-0000-0000-000000000005', 'RACE-SKU-2', 'Race sale parent', 1, 'unit', 10, 2, 10);
INSERT INTO purchase_orders (id, store_id, po_no, supplier_id, status, created_by_user_id, total)
VALUES ('10000000-0000-0000-0000-000000000060', '10000000-0000-0000-0000-000000000001', 'PO-RACE', '10000000-0000-0000-0000-000000000009', 'RECEIVED', '10000000-0000-0000-0000-000000000002', 3);
INSERT INTO purchase_order_items (id, store_id, purchase_order_id, product_id, quantity_ordered, quantity_received, purchase_unit_name_snapshot, base_unit_name_snapshot, conversion_factor, unit_price_purchase, line_total)
VALUES ('10000000-0000-0000-0000-000000000061', '10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000060', '10000000-0000-0000-0000-000000000005', 1, 0, 'unit', 'unit', 1, 3, 3);
INSERT INTO goods_receipts (id, store_id, receipt_no, purchase_order_id, warehouse_id, status, received_by_user_id)
VALUES ('10000000-0000-0000-0000-000000000062', '10000000-0000-0000-0000-000000000001', 'GR-RACE', '10000000-0000-0000-0000-000000000060', '10000000-0000-0000-0000-000000000006', 'RECEIVED', '10000000-0000-0000-0000-000000000002');
INSERT INTO goods_receipt_items (id, store_id, goods_receipt_id, purchase_order_item_id, quantity_purchase_unit, conversion_factor_snapshot, quantity_base_unit, unit_cost_purchase_actual, unit_cost_base_actual, cost_source)
VALUES
 ('10000000-0000-0000-0000-000000000063', '10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000062', '10000000-0000-0000-0000-000000000061', 1, 1, 1, 2, 2, 'RECEIPT_INVOICE'),
 ('10000000-0000-0000-0000-000000000073', '10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000062', '10000000-0000-0000-0000-000000000061', 1, 1, 1, 2, 2, 'RECEIPT_INVOICE');
INSERT INTO warehouse_transfers (id, store_id, transfer_no, source_warehouse_id, destination_warehouse_id, transit_warehouse_id, status, created_by_user_id)
VALUES ('10000000-0000-0000-0000-000000000064', '10000000-0000-0000-0000-000000000001', 'TR-RACE', '10000000-0000-0000-0000-000000000006', '10000000-0000-0000-0000-000000000007', '10000000-0000-0000-0000-000000000008', 'DISPATCHED', '10000000-0000-0000-0000-000000000002');
INSERT INTO warehouse_transfer_items (id, store_id, transfer_id, product_id, quantity, hpp_snapshot)
VALUES ('10000000-0000-0000-0000-000000000065', '10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000064', '10000000-0000-0000-0000-000000000005', 1, 2);
INSERT INTO warehouse_transfers (id, store_id, transfer_no, source_warehouse_id, destination_warehouse_id, transit_warehouse_id, status, created_by_user_id)
VALUES ('10000000-0000-0000-0000-000000000098', '10000000-0000-0000-0000-000000000001', 'TR-RACE-ORDER', '10000000-0000-0000-0000-000000000006', '10000000-0000-0000-0000-000000000007', '10000000-0000-0000-0000-000000000008', 'DISPATCHED', '10000000-0000-0000-0000-000000000002');
INSERT INTO warehouse_transfer_items (id, store_id, transfer_id, product_id, quantity, hpp_snapshot)
VALUES ('10000000-0000-0000-0000-000000000099', '10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000098', '10000000-0000-0000-0000-000000000005', 1, 2);
SQL

run_race_case() {
  local label="$1" ledger_id="$2" movement_type="$3" quantity_delta="$4" counter_warehouse_id="$5" link_table="$6" link_columns="$7" link_values="$8" update_sql="$9"
  printf '\nRace test: %s\n' "$label"
  (
    psql_run -c "BEGIN;
INSERT INTO stock_ledger (id, store_id, product_id, warehouse_id, counter_warehouse_id, quantity_delta, movement_type, unit_cost_snapshot, created_by_user_id)
VALUES ('$ledger_id', '10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000005', '10000000-0000-0000-0000-000000000006', $counter_warehouse_id, $quantity_delta, '$movement_type', 2, '10000000-0000-0000-0000-000000000002');
INSERT INTO $link_table ($link_columns) VALUES $link_values;
SELECT pg_sleep(2);
COMMIT;" >"/tmp/tosmart-ledger-race-writer-$ledger_id.log" 2>&1
  ) &
  local writer_pid=$!
  local ready=false
  for _ in $(seq 1 80); do
    if [[ "$(psql_run -Atc "SELECT count(*) FROM pg_stat_activity WHERE datname = current_database() AND query LIKE '%pg_sleep(2)%' AND state = 'active' AND pid <> pg_backend_pid();")" == "1" ]]; then
      ready=true
      break
    fi
    sleep 0.1
  done
  if [[ "$ready" != true ]]; then
    wait "$writer_pid" || true
    cat "/tmp/tosmart-ledger-race-writer-$ledger_id.log"
    echo "Could not observe link transaction for $label." >&2
    exit 1
  fi
  if psql_run -c "$update_sql" >"/tmp/tosmart-ledger-race-update-$ledger_id.log" 2>&1; then
    wait "$writer_pid" || true
    cat "/tmp/tosmart-ledger-race-writer-$ledger_id.log"
    echo "FAIL: concurrent mutation was accepted for $label." >&2
    exit 1
  fi
  wait "$writer_pid"
  if ! grep -q 'immutable after a stock ledger source is recorded' "/tmp/tosmart-ledger-race-update-$ledger_id.log"; then
    cat "/tmp/tosmart-ledger-race-update-$ledger_id.log"
    echo "Concurrent mutation failed unexpectedly for $label." >&2
    exit 1
  fi
  echo "PASS: mutation serialized and rejected for $label."
}

run_race_case 'source item versus ledger-link insertion' '10000000-0000-0000-0000-000000000050' 'SALE_OUT' -1 NULL ledger_sale_sources 'ledger_id, store_id, sale_item_id, product_id' "('10000000-0000-0000-0000-000000000050', '10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000020', '10000000-0000-0000-0000-000000000005')" "UPDATE sale_items SET quantity = 2 WHERE id = '10000000-0000-0000-0000-000000000020'"
run_race_case 'parent document versus ledger-link insertion' '10000000-0000-0000-0000-000000000070' 'SALE_OUT' -1 NULL ledger_sale_sources 'ledger_id, store_id, sale_item_id, product_id' "('10000000-0000-0000-0000-000000000070', '10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000068', '10000000-0000-0000-0000-000000000005')" "UPDATE sales SET invoice_no = 'INV-RACE-CHANGED' WHERE id = '10000000-0000-0000-0000-000000000067'"
run_race_case 'goods receipt item versus receipt-link insertion' '10000000-0000-0000-0000-000000000071' 'RECEIPT_IN' 1 NULL ledger_receipt_sources 'ledger_id, store_id, goods_receipt_item_id, product_id' "('10000000-0000-0000-0000-000000000071', '10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000073', '10000000-0000-0000-0000-000000000005')" "UPDATE goods_receipt_items SET unit_cost_base_actual = 4 WHERE id = '10000000-0000-0000-0000-000000000073'"
run_race_case 'purchase-order item versus receipt-link insertion' '10000000-0000-0000-0000-000000000074' 'RECEIPT_IN' 1 NULL ledger_receipt_sources 'ledger_id, store_id, goods_receipt_item_id, product_id' "('10000000-0000-0000-0000-000000000074', '10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000063', '10000000-0000-0000-0000-000000000005')" "UPDATE purchase_order_items SET unit_price_purchase = 4 WHERE id = '10000000-0000-0000-0000-000000000061'"
run_race_case 'warehouse transfer item versus transfer-link insertion' '10000000-0000-0000-0000-000000000072' 'TRANSFER_DISPATCH' -1 "'10000000-0000-0000-0000-000000000008'" ledger_transfer_sources 'ledger_id, store_id, transfer_item_id, product_id, stage' "('10000000-0000-0000-0000-000000000072', '10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000065', '10000000-0000-0000-0000-000000000005', 'DISPATCH_OUT')" "UPDATE warehouse_transfer_items SET quantity = 2 WHERE id = '10000000-0000-0000-0000-000000000065'"
run_race_case 'return status versus ledger-link insertion' '10000000-0000-0000-0000-000000000104' 'RETURN_IN' 1 NULL ledger_return_sources 'ledger_id, store_id, return_item_id, product_id' "('10000000-0000-0000-0000-000000000104', '10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000101', '10000000-0000-0000-0000-000000000005')" "UPDATE returns SET status = 'VOIDED' WHERE id = '10000000-0000-0000-0000-000000000100'"
run_race_case 'adjustment status versus ledger-link insertion' '10000000-0000-0000-0000-000000000105' 'ADJUSTMENT' 1 NULL ledger_adjustment_sources 'ledger_id, store_id, inventory_adjustment_item_id, product_id' "('10000000-0000-0000-0000-000000000105', '10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000103', '10000000-0000-0000-0000-000000000005')" "UPDATE inventory_adjustments SET status = 'DRAFT' WHERE id = '10000000-0000-0000-0000-000000000102'"

printf '\nRace test: payment amount update versus succeeded refund insertion\n'
(
  psql_run -c "BEGIN; UPDATE payments SET amount = 70 WHERE id = '10000000-0000-0000-0000-000000000084'; SELECT pg_sleep(2); COMMIT;" > /tmp/tosmart-payment-race-writer.log 2>&1
) &
payment_writer_pid=$!
payment_ready=false
for _ in $(seq 1 80); do
  if [[ "$(psql_run -Atc "SELECT count(*) FROM pg_stat_activity WHERE datname = current_database() AND query LIKE '%pg_sleep(2)%' AND state = 'active' AND pid <> pg_backend_pid();")" == "1" ]]; then payment_ready=true; break; fi
  sleep 0.1
done
if [[ "$payment_ready" != true ]]; then wait "$payment_writer_pid" || true; cat /tmp/tosmart-payment-race-writer.log; echo 'Could not observe payment update transaction.' >&2; exit 1; fi
if psql_run -c "INSERT INTO payment_refunds (id, store_id, sale_id, payment_id, refund_no, amount, method, refund_status, processed_by_user_id) VALUES ('10000000-0000-0000-0000-000000000095', '10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000018', '10000000-0000-0000-0000-000000000084', 'REFUND-RACE', 20, 'CASH', 'SUCCEEDED', '10000000-0000-0000-0000-000000000002');" >/tmp/tosmart-payment-race-refund.log 2>&1; then
  wait "$payment_writer_pid" || true
  echo 'FAIL: concurrent succeeded refund exceeded updated payment amount.' >&2
  exit 1
fi
wait "$payment_writer_pid"
if ! grep -q 'Refund total' /tmp/tosmart-payment-race-refund.log; then cat /tmp/tosmart-payment-race-refund.log; echo 'Concurrent refund failed unexpectedly.' >&2; exit 1; fi
echo 'PASS: succeeded refund serialized behind amount update and was rejected.'

printf '\nRace test: RECEIVE_IN versus DISPATCH_OUT source creation\n'
(
  psql_run -c "BEGIN; INSERT INTO stock_ledger (id, store_id, product_id, warehouse_id, counter_warehouse_id, quantity_delta, movement_type, unit_cost_snapshot, created_by_user_id) VALUES ('10000000-0000-0000-0000-000000000096', '10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000005', '10000000-0000-0000-0000-000000000006', '10000000-0000-0000-0000-000000000008', -1, 'TRANSFER_DISPATCH', 2, '10000000-0000-0000-0000-000000000002'); INSERT INTO ledger_transfer_sources (ledger_id, store_id, transfer_item_id, product_id, stage) VALUES ('10000000-0000-0000-0000-000000000096', '10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000099', '10000000-0000-0000-0000-000000000005', 'DISPATCH_OUT'); SELECT pg_sleep(2); COMMIT;" > /tmp/tosmart-transfer-race-dispatch.log 2>&1
) &
transfer_writer_pid=$!
transfer_ready=false
for _ in $(seq 1 80); do
  if [[ "$(psql_run -Atc "SELECT count(*) FROM pg_stat_activity WHERE datname = current_database() AND query LIKE '%pg_sleep(2)%' AND state = 'active' AND pid <> pg_backend_pid();")" == "1" ]]; then transfer_ready=true; break; fi
  sleep 0.1
done
if [[ "$transfer_ready" != true ]]; then wait "$transfer_writer_pid" || true; cat /tmp/tosmart-transfer-race-dispatch.log; echo 'Could not observe dispatch transaction.' >&2; exit 1; fi
if psql_run -c "INSERT INTO stock_ledger (id, store_id, product_id, warehouse_id, counter_warehouse_id, quantity_delta, movement_type, unit_cost_snapshot, created_by_user_id) VALUES ('10000000-0000-0000-0000-000000000097', '10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000005', '10000000-0000-0000-0000-000000000008', '10000000-0000-0000-0000-000000000007', -1, 'TRANSFER_RECEIPT', 2, '10000000-0000-0000-0000-000000000002'); INSERT INTO ledger_transfer_sources (ledger_id, store_id, transfer_item_id, product_id, stage) VALUES ('10000000-0000-0000-0000-000000000097', '10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000099', '10000000-0000-0000-0000-000000000005', 'RECEIVE_IN');" >/tmp/tosmart-transfer-race-receive.log 2>&1; then
  wait "$transfer_writer_pid" || true
  echo 'FAIL: concurrent receive was accepted before transfer reached RECEIVED.' >&2
  exit 1
fi
wait "$transfer_writer_pid"
if ! grep -q 'Invalid receipt ledger event' /tmp/tosmart-transfer-race-receive.log; then cat /tmp/tosmart-transfer-race-receive.log; echo 'Concurrent receive failed unexpectedly.' >&2; exit 1; fi
echo 'PASS: receive serialized behind dispatch but rejected until transfer status is RECEIVED.'

printf '\nAll local PostgreSQL ledger integrity tests passed.\n'
