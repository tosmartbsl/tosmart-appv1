-- Run only against a fresh, disposable Tosmart test database after `prisma migrate deploy`.
-- The outer transaction is committed so the separate-session lock test can reuse
-- the seeded race row. This file contains no Neon connection or destructive reset.
\set ON_ERROR_STOP on
BEGIN;

CREATE TEMP TABLE test_anchor (id integer);
CREATE FUNCTION pg_temp.assert_error(statement text, expected_state text, label text)
RETURNS void
LANGUAGE plpgsql
AS $$
DECLARE
  actual_state text;
  actual_message text;
BEGIN
  EXECUTE statement;
  RAISE EXCEPTION 'Expected SQLSTATE % for % but statement succeeded', expected_state, label USING ERRCODE = 'P0001';
EXCEPTION WHEN OTHERS THEN
  GET STACKED DIAGNOSTICS actual_state = RETURNED_SQLSTATE, actual_message = MESSAGE_TEXT;
  IF actual_state = expected_state THEN
    RAISE NOTICE 'PASS: % rejected with SQLSTATE %', label, actual_state;
  ELSE
    RAISE EXCEPTION 'FAIL: % returned SQLSTATE %, expected %; database message: %', label, actual_state, expected_state, actual_message USING ERRCODE = 'P0001';
  END IF;
END;
$$;
CREATE FUNCTION pg_temp.assert_source_pair_rejected(ledger_statement text, link_statement text, expected_state text, label text)
RETURNS void
LANGUAGE plpgsql
AS $$
DECLARE
  actual_state text;
  actual_message text;
BEGIN
  BEGIN
    EXECUTE ledger_statement;
    EXECUTE link_statement;
    RAISE EXCEPTION 'Expected source pair to be rejected: %', label USING ERRCODE = 'P0001';
  EXCEPTION WHEN OTHERS THEN
    GET STACKED DIAGNOSTICS actual_state = RETURNED_SQLSTATE, actual_message = MESSAGE_TEXT;
    IF actual_state = expected_state THEN
      RAISE NOTICE 'PASS: % rejected atomically with SQLSTATE %', label, actual_state;
    ELSE
      RAISE EXCEPTION 'FAIL: % returned SQLSTATE %, expected %; database message: %', label, actual_state, expected_state, actual_message USING ERRCODE = 'P0001';
    END IF;
  END;
END;
$$;

INSERT INTO stores (id, code, name, updated_at)
VALUES ('10000000-0000-0000-0000-000000000001', 'LEDGER-TEST', 'Ledger Test Store', now());
INSERT INTO users (id, store_id, email, name, password_hash, updated_at)
VALUES ('10000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', 'ledger-test@example.invalid', 'Ledger Tester', 'not-a-real-password-hash', now());
INSERT INTO categories (id, store_id, name, updated_at)
VALUES ('10000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000001', 'Test Category', now());
INSERT INTO units (id, store_id, name)
VALUES ('10000000-0000-0000-0000-000000000004', '10000000-0000-0000-0000-000000000001', 'unit');
INSERT INTO products (id, store_id, category_id, sku, name, base_unit_id, sale_price, hpp, updated_at)
VALUES ('10000000-0000-0000-0000-000000000005', '10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000003', 'LEDGER-TEST-SKU', 'Ledger Test Product', '10000000-0000-0000-0000-000000000004', 10, 2, now());
INSERT INTO warehouses (id, store_id, code, name, is_transit, updated_at) VALUES
  ('10000000-0000-0000-0000-000000000006', '10000000-0000-0000-0000-000000000001', 'MAIN', 'Main Warehouse', false, now()),
  ('10000000-0000-0000-0000-000000000007', '10000000-0000-0000-0000-000000000001', 'DEST', 'Destination Warehouse', false, now()),
  ('10000000-0000-0000-0000-000000000008', '10000000-0000-0000-0000-000000000001', 'TRANSIT', 'Transit Warehouse', true, now());
INSERT INTO suppliers (id, store_id, name, updated_at)
VALUES
  ('10000000-0000-0000-0000-000000000009', '10000000-0000-0000-0000-000000000001', 'Test Supplier', now()),
  ('10000000-0000-0000-0000-000000000033', '10000000-0000-0000-0000-000000000001', 'Replacement Supplier', now());
INSERT INTO purchase_orders (id, store_id, po_no, supplier_id, status, created_by_user_id, total)
VALUES ('10000000-0000-0000-0000-000000000010', '10000000-0000-0000-0000-000000000001', 'PO-LEDGER-1', '10000000-0000-0000-0000-000000000009', 'PARTIALLY_RECEIVED', '10000000-0000-0000-0000-000000000002', 9);
INSERT INTO purchase_order_items (id, store_id, purchase_order_id, product_id, quantity_ordered, quantity_received, purchase_unit_name_snapshot, base_unit_name_snapshot, conversion_factor, unit_price_purchase, line_total)
VALUES ('10000000-0000-0000-0000-000000000011', '10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000010', '10000000-0000-0000-0000-000000000005', 3, 2, 'unit', 'unit', 1, 3, 9);
INSERT INTO goods_receipts (id, store_id, receipt_no, purchase_order_id, warehouse_id, status, received_by_user_id)
VALUES ('10000000-0000-0000-0000-000000000012', '10000000-0000-0000-0000-000000000001', 'GR-LEDGER-1', '10000000-0000-0000-0000-000000000010', '10000000-0000-0000-0000-000000000006', 'RECEIVED', '10000000-0000-0000-0000-000000000002');
INSERT INTO inventory_adjustments (id, store_id, adjustment_no, warehouse_id, status, reason, created_by_user_id)
VALUES
  ('10000000-0000-0000-0000-000000000013', '10000000-0000-0000-0000-000000000001', 'ADJ-LEDGER-1', '10000000-0000-0000-0000-000000000006', 'POSTED', 'integration test', '10000000-0000-0000-0000-000000000002'),
  ('10000000-0000-0000-0000-000000000014', '10000000-0000-0000-0000-000000000001', 'ADJ-LEDGER-FREE', '10000000-0000-0000-0000-000000000006', 'DRAFT', 'integration test', '10000000-0000-0000-0000-000000000002'),
  ('10000000-0000-0000-0000-000000000015', '10000000-0000-0000-0000-000000000001', 'ADJ-LEDGER-CORRECTION', '10000000-0000-0000-0000-000000000006', 'POSTED', 'compensating correction', '10000000-0000-0000-0000-000000000002');
INSERT INTO warehouse_transfers (id, store_id, transfer_no, source_warehouse_id, destination_warehouse_id, transit_warehouse_id, status, created_by_user_id)
VALUES
  ('10000000-0000-0000-0000-000000000016', '10000000-0000-0000-0000-000000000001', 'TR-LEDGER-1', '10000000-0000-0000-0000-000000000006', '10000000-0000-0000-0000-000000000007', '10000000-0000-0000-0000-000000000008', 'DRAFT', '10000000-0000-0000-0000-000000000002'),
  ('10000000-0000-0000-0000-000000000017', '10000000-0000-0000-0000-000000000001', 'TR-LEDGER-FREE', '10000000-0000-0000-0000-000000000006', '10000000-0000-0000-0000-000000000007', '10000000-0000-0000-0000-000000000008', 'DRAFT', '10000000-0000-0000-0000-000000000002');
INSERT INTO sales (id, store_id, invoice_no, order_type, cashier_user_id, warehouse_id, sale_status, fulfillment_status, subtotal, total)
VALUES ('10000000-0000-0000-0000-000000000018', '10000000-0000-0000-0000-000000000001', 'INV-LEDGER-1', 'TOSCO', '10000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000006', 'COMPLETED', 'WAITING', 50, 50);
INSERT INTO sale_items (id, store_id, sale_id, product_id, sku_snapshot, name_snapshot, quantity, unit_name_snapshot, unit_price, hpp_snapshot, line_total)
VALUES
  ('10000000-0000-0000-0000-000000000019', '10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000018', '10000000-0000-0000-0000-000000000005', 'LEDGER-TEST-SKU', 'Ledger Test Product', 5, 'unit', 10, 2, 50),
  ('10000000-0000-0000-0000-000000000020', '10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000018', '10000000-0000-0000-0000-000000000005', 'LEDGER-TEST-SKU', 'Race Test Product', 1, 'unit', 10, 2, 10),
  ('10000000-0000-0000-0000-000000000021', '10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000018', '10000000-0000-0000-0000-000000000005', 'LEDGER-TEST-SKU', 'Unlinked Test Product', 1, 'unit', 10, 2, 10);
INSERT INTO returns (id, store_id, return_no, sale_id, processed_by_user_id, warehouse_id, status)
VALUES
  ('10000000-0000-0000-0000-000000000022', '10000000-0000-0000-0000-000000000001', 'RET-LEDGER-1', '10000000-0000-0000-0000-000000000018', '10000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000006', 'COMPLETED'),
  ('10000000-0000-0000-0000-000000000023', '10000000-0000-0000-0000-000000000001', 'RET-LEDGER-FREE', '10000000-0000-0000-0000-000000000018', '10000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000006', 'COMPLETED'),
  ('10000000-0000-0000-0000-000000000075', '10000000-0000-0000-0000-000000000001', 'RET-LEDGER-VOIDED', '10000000-0000-0000-0000-000000000018', '10000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000006', 'VOIDED'),
  ('10000000-0000-0000-0000-000000000076', '10000000-0000-0000-0000-000000000001', 'RET-LEDGER-DRAFT', '10000000-0000-0000-0000-000000000018', '10000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000006', 'DRAFT'),
  ('10000000-0000-0000-0000-000000000100', '10000000-0000-0000-0000-000000000001', 'RET-LEDGER-RACE', '10000000-0000-0000-0000-000000000018', '10000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000006', 'COMPLETED');
INSERT INTO return_items (id, store_id, sale_id, return_id, sale_item_id, quantity, unit_price_snapshot)
VALUES
  ('10000000-0000-0000-0000-000000000024', '10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000018', '10000000-0000-0000-0000-000000000022', '10000000-0000-0000-0000-000000000019', 1, 10),
  ('10000000-0000-0000-0000-000000000025', '10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000018', '10000000-0000-0000-0000-000000000023', '10000000-0000-0000-0000-000000000019', 1, 10),
  ('10000000-0000-0000-0000-000000000077', '10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000018', '10000000-0000-0000-0000-000000000075', '10000000-0000-0000-0000-000000000019', 1, 10),
  ('10000000-0000-0000-0000-000000000078', '10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000018', '10000000-0000-0000-0000-000000000076', '10000000-0000-0000-0000-000000000019', 1, 10);
INSERT INTO goods_receipt_items (id, store_id, goods_receipt_id, purchase_order_item_id, quantity_purchase_unit, conversion_factor_snapshot, quantity_base_unit, unit_cost_purchase_actual, unit_cost_base_actual, cost_source)
VALUES
  ('10000000-0000-0000-0000-000000000026', '10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000012', '10000000-0000-0000-0000-000000000011', 2, 1, 2, 3, 3, 'RECEIPT_INVOICE'),
  ('10000000-0000-0000-0000-000000000027', '10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000012', '10000000-0000-0000-0000-000000000011', 1, 1, 1, 3, 3, 'RECEIPT_INVOICE');
INSERT INTO return_items (id, store_id, sale_id, return_id, sale_item_id, quantity, unit_price_snapshot)
VALUES ('10000000-0000-0000-0000-000000000101', '10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000018', '10000000-0000-0000-0000-000000000100', '10000000-0000-0000-0000-000000000019', 1, 10);
INSERT INTO inventory_adjustments (id, store_id, adjustment_no, warehouse_id, status, reason, created_by_user_id)
VALUES ('10000000-0000-0000-0000-000000000102', '10000000-0000-0000-0000-000000000001', 'ADJ-LEDGER-RACE', '10000000-0000-0000-0000-000000000006', 'POSTED', 'concurrency regression', '10000000-0000-0000-0000-000000000002');
INSERT INTO inventory_adjustment_items (id, store_id, adjustment_id, product_id, system_quantity, counted_quantity, quantity_delta, hpp_snapshot)
VALUES
  ('10000000-0000-0000-0000-000000000103', '10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000102', '10000000-0000-0000-0000-000000000005', 1, 2, 1, 2),
  ('10000000-0000-0000-0000-000000000028', '10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000013', '10000000-0000-0000-0000-000000000005', 1, 3, 2, 2),
  ('10000000-0000-0000-0000-000000000029', '10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000014', '10000000-0000-0000-0000-000000000005', 1, 2, 1, 2),
  ('10000000-0000-0000-0000-000000000030', '10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000015', '10000000-0000-0000-0000-000000000005', 3, 1, -2, 2);
INSERT INTO warehouse_transfer_items (id, store_id, transfer_id, product_id, quantity, hpp_snapshot)
VALUES
  ('10000000-0000-0000-0000-000000000031', '10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000016', '10000000-0000-0000-0000-000000000005', 2, 2),
  ('10000000-0000-0000-0000-000000000032', '10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000017', '10000000-0000-0000-0000-000000000005', 1, 2);

-- Unlinked source rows remain editable/deletable according to ordinary constraints.
UPDATE sale_items SET quantity = 2 WHERE id = '10000000-0000-0000-0000-000000000021';
DELETE FROM sale_items WHERE id = '10000000-0000-0000-0000-000000000021';
UPDATE return_items SET quantity = 1.5 WHERE id = '10000000-0000-0000-0000-000000000025';
DELETE FROM return_items WHERE id = '10000000-0000-0000-0000-000000000025';
UPDATE goods_receipt_items SET unit_cost_purchase_actual = 4, unit_cost_base_actual = 4 WHERE id = '10000000-0000-0000-0000-000000000027';
DELETE FROM goods_receipt_items WHERE id = '10000000-0000-0000-0000-000000000027';
UPDATE inventory_adjustment_items SET counted_quantity = 3, quantity_delta = 2 WHERE id = '10000000-0000-0000-0000-000000000029';
UPDATE warehouse_transfer_items SET quantity = 3 WHERE id = '10000000-0000-0000-0000-000000000032';

-- A return may post only after completion; VOIDED and non-posted headers are rejected.
SELECT pg_temp.assert_source_pair_rejected(
  $q$INSERT INTO stock_ledger (id, store_id, product_id, warehouse_id, quantity_delta, movement_type, unit_cost_snapshot, created_by_user_id) VALUES ('10000000-0000-0000-0000-000000000079', '10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000005', '10000000-0000-0000-0000-000000000006', 1, 'RETURN_IN', 2, '10000000-0000-0000-0000-000000000002')$q$,
  $q$INSERT INTO ledger_return_sources (ledger_id, store_id, return_item_id, product_id) VALUES ('10000000-0000-0000-0000-000000000079', '10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000077', '10000000-0000-0000-0000-000000000005')$q$,
  '23514', 'VOIDED return ledger source');
SELECT pg_temp.assert_source_pair_rejected(
  $q$INSERT INTO stock_ledger (id, store_id, product_id, warehouse_id, quantity_delta, movement_type, unit_cost_snapshot, created_by_user_id) VALUES ('10000000-0000-0000-0000-000000000080', '10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000005', '10000000-0000-0000-0000-000000000006', 1, 'RETURN_IN', 2, '10000000-0000-0000-0000-000000000002')$q$,
  $q$INSERT INTO ledger_return_sources (ledger_id, store_id, return_item_id, product_id) VALUES ('10000000-0000-0000-0000-000000000080', '10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000078', '10000000-0000-0000-0000-000000000005')$q$,
  '23514', 'unposted return ledger source');

-- Draft adjustment is not postable; POSTED adjustment below remains valid.
SELECT pg_temp.assert_source_pair_rejected(
  $q$INSERT INTO stock_ledger (id, store_id, product_id, warehouse_id, quantity_delta, movement_type, unit_cost_snapshot, created_by_user_id) VALUES ('10000000-0000-0000-0000-000000000083', '10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000005', '10000000-0000-0000-0000-000000000006', 1, 'ADJUSTMENT', 2, '10000000-0000-0000-0000-000000000002')$q$,
  $q$INSERT INTO ledger_adjustment_sources (ledger_id, store_id, inventory_adjustment_item_id, product_id) VALUES ('10000000-0000-0000-0000-000000000083', '10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000029', '10000000-0000-0000-0000-000000000005')$q$,
  '23514', 'DRAFT adjustment ledger source');
DELETE FROM inventory_adjustment_items WHERE id = '10000000-0000-0000-0000-000000000029';

-- Payment changes are allowed only when successful refunds remain covered.
INSERT INTO payments (id, store_id, sale_id, method, amount, payment_status) VALUES
  ('10000000-0000-0000-0000-000000000084', '10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000018', 'CASH', 100, 'PAID'),
  ('10000000-0000-0000-0000-000000000085', '10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000018', 'CASH', 10, 'PAID');
INSERT INTO payment_refunds (id, store_id, sale_id, payment_id, refund_no, amount, method, refund_status, processed_by_user_id) VALUES
  ('10000000-0000-0000-0000-000000000086', '10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000018', '10000000-0000-0000-0000-000000000084', 'REFUND-SUCCEEDED', 60, 'CASH', 'SUCCEEDED', '10000000-0000-0000-0000-000000000002'),
  ('10000000-0000-0000-0000-000000000087', '10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000018', '10000000-0000-0000-0000-000000000084', 'REFUND-FAILED', 70, 'CASH', 'FAILED', '10000000-0000-0000-0000-000000000002'),
  ('10000000-0000-0000-0000-000000000088', '10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000018', '10000000-0000-0000-0000-000000000084', 'REFUND-CANCELLED', 70, 'CASH', 'CANCELLED', '10000000-0000-0000-0000-000000000002'),
  ('10000000-0000-0000-0000-000000000107', '10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000018', '10000000-0000-0000-0000-000000000084', 'REFUND-PENDING', 70, 'CASH', 'PENDING', '10000000-0000-0000-0000-000000000002');
UPDATE payments SET amount = 5 WHERE id = '10000000-0000-0000-0000-000000000085';
UPDATE payments SET amount = 60 WHERE id = '10000000-0000-0000-0000-000000000084';
UPDATE payments SET amount = 80 WHERE id = '10000000-0000-0000-0000-000000000084';
SELECT pg_temp.assert_error($q$UPDATE payments SET amount = 59 WHERE id = '10000000-0000-0000-0000-000000000084'$q$, '23514', 'payment amount below succeeded refunds');

-- Each valid ledger row is inserted before its single typed source link.
INSERT INTO stock_ledger (id, store_id, product_id, warehouse_id, counter_warehouse_id, quantity_delta, movement_type, unit_cost_snapshot, created_by_user_id) VALUES
  ('10000000-0000-0000-0000-000000000041', '10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000005', '10000000-0000-0000-0000-000000000006', NULL, -5, 'SALE_OUT', 2, '10000000-0000-0000-0000-000000000002'),
  ('10000000-0000-0000-0000-000000000042', '10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000005', '10000000-0000-0000-0000-000000000006', NULL, 1, 'RETURN_IN', 2, '10000000-0000-0000-0000-000000000002'),
  ('10000000-0000-0000-0000-000000000043', '10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000005', '10000000-0000-0000-0000-000000000006', NULL, 2, 'RECEIPT_IN', 3, '10000000-0000-0000-0000-000000000002'),
  ('10000000-0000-0000-0000-000000000044', '10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000005', '10000000-0000-0000-0000-000000000006', NULL, 2, 'ADJUSTMENT', 2, '10000000-0000-0000-0000-000000000002'),
  ('10000000-0000-0000-0000-000000000045', '10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000005', '10000000-0000-0000-0000-000000000006', '10000000-0000-0000-0000-000000000008', -2, 'TRANSFER_DISPATCH', 2, '10000000-0000-0000-0000-000000000002');
INSERT INTO ledger_sale_sources (ledger_id, store_id, sale_item_id, product_id) VALUES ('10000000-0000-0000-0000-000000000041', '10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000019', '10000000-0000-0000-0000-000000000005');
INSERT INTO ledger_return_sources (ledger_id, store_id, return_item_id, product_id) VALUES ('10000000-0000-0000-0000-000000000042', '10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000024', '10000000-0000-0000-0000-000000000005');
INSERT INTO ledger_receipt_sources (ledger_id, store_id, goods_receipt_item_id, product_id) VALUES ('10000000-0000-0000-0000-000000000043', '10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000026', '10000000-0000-0000-0000-000000000005');
-- Receiving a purchase must be able to advance its status after the receipt source link is posted.
UPDATE purchase_orders SET status = 'RECEIVED' WHERE id = '10000000-0000-0000-0000-000000000010';
INSERT INTO ledger_adjustment_sources (ledger_id, store_id, inventory_adjustment_item_id, product_id) VALUES ('10000000-0000-0000-0000-000000000044', '10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000028', '10000000-0000-0000-0000-000000000005');
UPDATE warehouse_transfers SET status = 'DISPATCHED', dispatched_by_user_id = '10000000-0000-0000-0000-000000000002', dispatched_at = now() WHERE id = '10000000-0000-0000-0000-000000000016';
INSERT INTO ledger_transfer_sources (ledger_id, store_id, transfer_item_id, product_id, stage) VALUES ('10000000-0000-0000-0000-000000000045', '10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000031', '10000000-0000-0000-0000-000000000005', 'DISPATCH_OUT');
SELECT pg_temp.assert_source_pair_rejected(
  $q$INSERT INTO stock_ledger (id, store_id, product_id, warehouse_id, counter_warehouse_id, quantity_delta, movement_type, unit_cost_snapshot, created_by_user_id) VALUES ('10000000-0000-0000-0000-000000000092', '10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000005', '10000000-0000-0000-0000-000000000006', '10000000-0000-0000-0000-000000000008', -2, 'TRANSFER_DISPATCH', 2, '10000000-0000-0000-0000-000000000002')$q$,
  $q$INSERT INTO ledger_transfer_sources (ledger_id, store_id, transfer_item_id, product_id, stage) VALUES ('10000000-0000-0000-0000-000000000092', '10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000031', '10000000-0000-0000-0000-000000000005', 'DISPATCH_OUT')$q$,
  '23505', 'duplicate DISPATCH_OUT stage');

-- The transfer's allowed dispatch-to-receipt lifecycle advances once dispatch is linked.
UPDATE warehouse_transfers SET status = 'RECEIVED', received_by_user_id = '10000000-0000-0000-0000-000000000002', received_at = now() WHERE id = '10000000-0000-0000-0000-000000000016';
INSERT INTO stock_ledger (id, store_id, product_id, warehouse_id, counter_warehouse_id, quantity_delta, movement_type, unit_cost_snapshot, created_by_user_id)
VALUES ('10000000-0000-0000-0000-000000000046', '10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000005', '10000000-0000-0000-0000-000000000008', '10000000-0000-0000-0000-000000000007', -2, 'TRANSFER_RECEIPT', 2, '10000000-0000-0000-0000-000000000002');
INSERT INTO ledger_transfer_sources (ledger_id, store_id, transfer_item_id, product_id, stage) VALUES ('10000000-0000-0000-0000-000000000046', '10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000031', '10000000-0000-0000-0000-000000000005', 'RECEIVE_IN');

-- Receive requires the matching dispatch stage and the RECEIVED workflow state.
SELECT pg_temp.assert_source_pair_rejected(
  $q$INSERT INTO stock_ledger (id, store_id, product_id, warehouse_id, counter_warehouse_id, quantity_delta, movement_type, unit_cost_snapshot, created_by_user_id) VALUES ('10000000-0000-0000-0000-000000000089', '10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000005', '10000000-0000-0000-0000-000000000008', '10000000-0000-0000-0000-000000000007', -1, 'TRANSFER_RECEIPT', 2, '10000000-0000-0000-0000-000000000002')$q$,
  $q$INSERT INTO ledger_transfer_sources (ledger_id, store_id, transfer_item_id, product_id, stage) VALUES ('10000000-0000-0000-0000-000000000089', '10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000032', '10000000-0000-0000-0000-000000000005', 'RECEIVE_IN')$q$,
  '23514', 'receive from transfer not yet dispatched/received');
UPDATE warehouse_transfers SET status = 'DISPATCHED' WHERE id = '10000000-0000-0000-0000-000000000017';
SELECT pg_temp.assert_source_pair_rejected(
  $q$INSERT INTO stock_ledger (id, store_id, product_id, warehouse_id, counter_warehouse_id, quantity_delta, movement_type, unit_cost_snapshot, created_by_user_id) VALUES ('10000000-0000-0000-0000-000000000090', '10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000005', '10000000-0000-0000-0000-000000000008', '10000000-0000-0000-0000-000000000007', -1, 'TRANSFER_RECEIPT', 2, '10000000-0000-0000-0000-000000000002')$q$,
  $q$INSERT INTO ledger_transfer_sources (ledger_id, store_id, transfer_item_id, product_id, stage) VALUES ('10000000-0000-0000-0000-000000000090', '10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000032', '10000000-0000-0000-0000-000000000005', 'RECEIVE_IN')$q$,
  '23514', 'RECEIVE_IN before transfer reaches RECEIVED');
UPDATE warehouse_transfers SET status = 'RECEIVED' WHERE id = '10000000-0000-0000-0000-000000000017';
SELECT pg_temp.assert_source_pair_rejected(
  $q$INSERT INTO stock_ledger (id, store_id, product_id, warehouse_id, counter_warehouse_id, quantity_delta, movement_type, unit_cost_snapshot, created_by_user_id) VALUES ('10000000-0000-0000-0000-000000000091', '10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000005', '10000000-0000-0000-0000-000000000008', '10000000-0000-0000-0000-000000000007', -1, 'TRANSFER_RECEIPT', 2, '10000000-0000-0000-0000-000000000002')$q$,
  $q$INSERT INTO ledger_transfer_sources (ledger_id, store_id, transfer_item_id, product_id, stage) VALUES ('10000000-0000-0000-0000-000000000091', '10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000032', '10000000-0000-0000-0000-000000000005', 'RECEIVE_IN')$q$,
  '23514', 'RECEIVE_IN without prior DISPATCH_OUT');

-- A second receive record is rejected by the per-item stage uniqueness.
SELECT pg_temp.assert_source_pair_rejected(
  $q$INSERT INTO stock_ledger (id, store_id, product_id, warehouse_id, counter_warehouse_id, quantity_delta, movement_type, unit_cost_snapshot, created_by_user_id) VALUES ('10000000-0000-0000-0000-000000000093', '10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000005', '10000000-0000-0000-0000-000000000008', '10000000-0000-0000-0000-000000000007', -2, 'TRANSFER_RECEIPT', 2, '10000000-0000-0000-0000-000000000002')$q$,
  $q$INSERT INTO ledger_transfer_sources (ledger_id, store_id, transfer_item_id, product_id, stage) VALUES ('10000000-0000-0000-0000-000000000093', '10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000031', '10000000-0000-0000-0000-000000000005', 'RECEIVE_IN')$q$,
  '23505', 'duplicate RECEIVE_IN stage');
SELECT pg_temp.assert_source_pair_rejected(
  $q$INSERT INTO stock_ledger (id, store_id, product_id, warehouse_id, counter_warehouse_id, quantity_delta, movement_type, unit_cost_snapshot, created_by_user_id) VALUES ('10000000-0000-0000-0000-000000000094', '10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000005', '10000000-0000-0000-0000-000000000008', '10000000-0000-0000-0000-000000000007', -3, 'TRANSFER_RECEIPT', 2, '10000000-0000-0000-0000-000000000002')$q$,
  $q$INSERT INTO ledger_transfer_sources (ledger_id, store_id, transfer_item_id, product_id, stage) VALUES ('10000000-0000-0000-0000-000000000094', '10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000032', '10000000-0000-0000-0000-000000000005', 'RECEIVE_IN')$q$,
  '23514', 'mismatched transfer quantity');
SELECT pg_temp.assert_source_pair_rejected(
  $q$INSERT INTO stock_ledger (id, store_id, product_id, warehouse_id, counter_warehouse_id, quantity_delta, movement_type, unit_cost_snapshot, created_by_user_id) VALUES ('10000000-0000-0000-0000-000000000106', '10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000005', '10000000-0000-0000-0000-000000000006', '10000000-0000-0000-0000-000000000007', -1, 'TRANSFER_RECEIPT', 2, '10000000-0000-0000-0000-000000000002')$q$,
  $q$INSERT INTO ledger_transfer_sources (ledger_id, store_id, transfer_item_id, product_id, stage) VALUES ('10000000-0000-0000-0000-000000000106', '10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000032', '10000000-0000-0000-0000-000000000005', 'RECEIVE_IN')$q$,
  '23514', 'mismatched transfer warehouse locations');
DELETE FROM warehouse_transfer_items WHERE id = '10000000-0000-0000-0000-000000000032';

-- An invalid source event rolls back both the ledger row and attempted link.
SET CONSTRAINTS ALL DEFERRED;
DO $$
DECLARE rejected boolean := false;
BEGIN
  BEGIN
    INSERT INTO stock_ledger (id, store_id, product_id, warehouse_id, quantity_delta, movement_type, unit_cost_snapshot, created_by_user_id)
    VALUES ('10000000-0000-0000-0000-000000000047', '10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000005', '10000000-0000-0000-0000-000000000006', -4, 'SALE_OUT', 2, '10000000-0000-0000-0000-000000000002');
    INSERT INTO ledger_sale_sources (ledger_id, store_id, sale_item_id, product_id)
    VALUES ('10000000-0000-0000-0000-000000000047', '10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000019', '10000000-0000-0000-0000-000000000005');
  EXCEPTION WHEN check_violation THEN rejected := true;
  END;
  IF NOT rejected THEN RAISE EXCEPTION 'FAIL: mismatched sale source was accepted'; END IF;
  IF EXISTS (SELECT 1 FROM stock_ledger WHERE id = '10000000-0000-0000-0000-000000000047') THEN RAISE EXCEPTION 'FAIL: rejected source left a partial ledger row'; END IF;
  RAISE NOTICE 'PASS: mismatched typed source rejected and ledger insert rolled back';
END;
$$;
DO $$
DECLARE rejected boolean := false;
BEGIN
  BEGIN
    INSERT INTO stock_ledger (id, store_id, product_id, warehouse_id, quantity_delta, movement_type, unit_cost_snapshot, created_by_user_id)
    VALUES ('10000000-0000-0000-0000-000000000049', '10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000005', '10000000-0000-0000-0000-000000000006', -1, 'SALE_OUT', 2, '10000000-0000-0000-0000-000000000002');
    INSERT INTO ledger_sale_sources (ledger_id, store_id, sale_item_id, product_id)
    VALUES ('10000000-0000-0000-0000-000000000049', '10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-999999999999', '10000000-0000-0000-0000-000000000005');
  EXCEPTION WHEN foreign_key_violation THEN rejected := true;
  END;
  IF NOT rejected THEN RAISE EXCEPTION 'FAIL: nonexistent source was accepted'; END IF;
  IF EXISTS (SELECT 1 FROM stock_ledger WHERE id = '10000000-0000-0000-0000-000000000049') THEN RAISE EXCEPTION 'FAIL: rejected missing source left a partial ledger row'; END IF;
  RAISE NOTICE 'PASS: missing typed source rejected and ledger insert rolled back';
END;
$$;

SET CONSTRAINTS ALL IMMEDIATE;

-- Linked source item facts and parent transaction/location facts are immutable.
SELECT pg_temp.assert_error($q$UPDATE sale_items SET quantity = 6 WHERE id = '10000000-0000-0000-0000-000000000019'$q$, '55000', 'sale item quantity update');
SELECT pg_temp.assert_error($q$UPDATE sale_items SET hpp_snapshot = 9 WHERE id = '10000000-0000-0000-0000-000000000019'$q$, '55000', 'sale item HPP update');
SELECT pg_temp.assert_error($q$DELETE FROM sale_items WHERE id = '10000000-0000-0000-0000-000000000019'$q$, '55000', 'sale item delete');
SELECT pg_temp.assert_error($q$UPDATE sales SET warehouse_id = '10000000-0000-0000-0000-000000000007' WHERE id = '10000000-0000-0000-0000-000000000018'$q$, '55000', 'sale warehouse update');
SELECT pg_temp.assert_error($q$DELETE FROM sales WHERE id = '10000000-0000-0000-0000-000000000018'$q$, '55000', 'sale parent delete');
UPDATE sale_items SET returned_quantity = 1 WHERE id = '10000000-0000-0000-0000-000000000019';
UPDATE sales SET fulfillment_status = 'COMPLETED' WHERE id = '10000000-0000-0000-0000-000000000018';

SELECT pg_temp.assert_error($q$UPDATE return_items SET quantity = 2 WHERE id = '10000000-0000-0000-0000-000000000024'$q$, '55000', 'return item quantity update');
SELECT pg_temp.assert_error($q$UPDATE return_items SET unit_price_snapshot = 12 WHERE id = '10000000-0000-0000-0000-000000000024'$q$, '55000', 'return price snapshot update');
SELECT pg_temp.assert_error($q$DELETE FROM return_items WHERE id = '10000000-0000-0000-0000-000000000024'$q$, '55000', 'return item delete');
SELECT pg_temp.assert_error($q$UPDATE returns SET warehouse_id = '10000000-0000-0000-0000-000000000007' WHERE id = '10000000-0000-0000-0000-000000000022'$q$, '55000', 'return warehouse update');
SELECT pg_temp.assert_error($q$UPDATE returns SET status = 'VOIDED' WHERE id = '10000000-0000-0000-0000-000000000022'$q$, '55000', 'return status update');
SELECT pg_temp.assert_error($q$DELETE FROM returns WHERE id = '10000000-0000-0000-0000-000000000022'$q$, '55000', 'return parent delete');

SELECT pg_temp.assert_error($q$UPDATE goods_receipt_items SET quantity_base_unit = 4 WHERE id = '10000000-0000-0000-0000-000000000026'$q$, '55000', 'receipt quantity update');
SELECT pg_temp.assert_error($q$UPDATE goods_receipt_items SET unit_cost_base_actual = 4 WHERE id = '10000000-0000-0000-0000-000000000026'$q$, '55000', 'receipt HPP update');
SELECT pg_temp.assert_error($q$DELETE FROM goods_receipt_items WHERE id = '10000000-0000-0000-0000-000000000026'$q$, '55000', 'receipt item delete');
SELECT pg_temp.assert_error($q$UPDATE goods_receipts SET warehouse_id = '10000000-0000-0000-0000-000000000007' WHERE id = '10000000-0000-0000-0000-000000000012'$q$, '55000', 'receipt warehouse update');
SELECT pg_temp.assert_error($q$DELETE FROM goods_receipts WHERE id = '10000000-0000-0000-0000-000000000012'$q$, '55000', 'receipt parent delete');
SELECT pg_temp.assert_error($q$UPDATE purchase_order_items SET unit_price_purchase = 4 WHERE id = '10000000-0000-0000-0000-000000000011'$q$, '55000', 'receipt linked purchase-order price update');
SELECT pg_temp.assert_error($q$UPDATE purchase_orders SET po_no = 'PO-RENAMED' WHERE id = '10000000-0000-0000-0000-000000000010'$q$, '55000', 'receipt linked purchase-order identity update');
SELECT pg_temp.assert_error($q$UPDATE purchase_orders SET supplier_id = '10000000-0000-0000-0000-000000000033' WHERE id = '10000000-0000-0000-0000-000000000010'$q$, '55000', 'receipt linked purchase-order supplier update');
SELECT pg_temp.assert_error($q$UPDATE purchase_orders SET total = 10 WHERE id = '10000000-0000-0000-0000-000000000010'$q$, '55000', 'receipt linked purchase-order business fact update');
SELECT pg_temp.assert_error($q$UPDATE purchase_orders SET status = 'CANCELLED' WHERE id = '10000000-0000-0000-0000-000000000010'$q$, '55000', 'receipt linked purchase-order status regression');
SELECT pg_temp.assert_error($q$DELETE FROM purchase_orders WHERE id = '10000000-0000-0000-0000-000000000010'$q$, '55000', 'receipt linked purchase-order delete');
UPDATE purchase_order_items SET quantity_received = 3 WHERE id = '10000000-0000-0000-0000-000000000011';

SELECT pg_temp.assert_error($q$UPDATE inventory_adjustment_items SET quantity_delta = 3, counted_quantity = 4 WHERE id = '10000000-0000-0000-0000-000000000028'$q$, '55000', 'adjustment quantity update');
SELECT pg_temp.assert_error($q$UPDATE inventory_adjustment_items SET hpp_snapshot = 4 WHERE id = '10000000-0000-0000-0000-000000000028'$q$, '55000', 'adjustment HPP update');
SELECT pg_temp.assert_error($q$DELETE FROM inventory_adjustment_items WHERE id = '10000000-0000-0000-0000-000000000028'$q$, '55000', 'adjustment item delete');
SELECT pg_temp.assert_error($q$UPDATE inventory_adjustments SET warehouse_id = '10000000-0000-0000-0000-000000000007' WHERE id = '10000000-0000-0000-0000-000000000013'$q$, '55000', 'adjustment warehouse update');
SELECT pg_temp.assert_error($q$UPDATE inventory_adjustments SET status = 'DRAFT' WHERE id = '10000000-0000-0000-0000-000000000013'$q$, '55000', 'posted adjustment status update');
SELECT pg_temp.assert_error($q$DELETE FROM inventory_adjustments WHERE id = '10000000-0000-0000-0000-000000000013'$q$, '55000', 'adjustment parent delete');

SELECT pg_temp.assert_error($q$UPDATE warehouse_transfer_items SET quantity = 3 WHERE id = '10000000-0000-0000-0000-000000000031'$q$, '55000', 'transfer quantity update');
SELECT pg_temp.assert_error($q$UPDATE warehouse_transfer_items SET hpp_snapshot = 4 WHERE id = '10000000-0000-0000-0000-000000000031'$q$, '55000', 'transfer HPP update');
SELECT pg_temp.assert_error($q$DELETE FROM warehouse_transfer_items WHERE id = '10000000-0000-0000-0000-000000000031'$q$, '55000', 'transfer item delete');
SELECT pg_temp.assert_error($q$UPDATE warehouse_transfers SET source_warehouse_id = '10000000-0000-0000-0000-000000000007' WHERE id = '10000000-0000-0000-0000-000000000016'$q$, '55000', 'transfer source location update');
SELECT pg_temp.assert_error($q$UPDATE warehouse_transfers SET status = 'CANCELLED' WHERE id = '10000000-0000-0000-0000-000000000016'$q$, '55000', 'transfer status regression');
SELECT pg_temp.assert_error($q$DELETE FROM warehouse_transfers WHERE id = '10000000-0000-0000-0000-000000000016'$q$, '55000', 'transfer parent delete');

-- Typed source links remain append-only for every source subtype.
SELECT pg_temp.assert_error($q$UPDATE ledger_sale_sources SET product_id = product_id WHERE ledger_id = '10000000-0000-0000-0000-000000000041'$q$, '55000', 'sale source link update');
SELECT pg_temp.assert_error($q$DELETE FROM ledger_sale_sources WHERE ledger_id = '10000000-0000-0000-0000-000000000041'$q$, '55000', 'sale source link delete');
SELECT pg_temp.assert_error($q$UPDATE ledger_return_sources SET product_id = product_id WHERE ledger_id = '10000000-0000-0000-0000-000000000042'$q$, '55000', 'return source link update');
SELECT pg_temp.assert_error($q$DELETE FROM ledger_return_sources WHERE ledger_id = '10000000-0000-0000-0000-000000000042'$q$, '55000', 'return source link delete');
SELECT pg_temp.assert_error($q$UPDATE ledger_receipt_sources SET product_id = product_id WHERE ledger_id = '10000000-0000-0000-0000-000000000043'$q$, '55000', 'receipt source link update');
SELECT pg_temp.assert_error($q$DELETE FROM ledger_receipt_sources WHERE ledger_id = '10000000-0000-0000-0000-000000000043'$q$, '55000', 'receipt source link delete');
SELECT pg_temp.assert_error($q$UPDATE ledger_adjustment_sources SET product_id = product_id WHERE ledger_id = '10000000-0000-0000-0000-000000000044'$q$, '55000', 'adjustment source link update');
SELECT pg_temp.assert_error($q$DELETE FROM ledger_adjustment_sources WHERE ledger_id = '10000000-0000-0000-0000-000000000044'$q$, '55000', 'adjustment source link delete');
SELECT pg_temp.assert_error($q$UPDATE ledger_transfer_sources SET stage = stage WHERE ledger_id = '10000000-0000-0000-0000-000000000045'$q$, '55000', 'transfer source link update');
SELECT pg_temp.assert_error($q$DELETE FROM ledger_transfer_sources WHERE ledger_id = '10000000-0000-0000-0000-000000000045'$q$, '55000', 'transfer source link delete');

-- A correction is a new adjustment document and a new typed ledger source, not an edit.
SET CONSTRAINTS ALL DEFERRED;
INSERT INTO stock_ledger (id, store_id, product_id, warehouse_id, quantity_delta, movement_type, unit_cost_snapshot, created_by_user_id)
VALUES ('10000000-0000-0000-0000-000000000048', '10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000005', '10000000-0000-0000-0000-000000000006', -2, 'ADJUSTMENT', 2, '10000000-0000-0000-0000-000000000002');
INSERT INTO ledger_adjustment_sources (ledger_id, store_id, inventory_adjustment_item_id, product_id)
VALUES ('10000000-0000-0000-0000-000000000048', '10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000030', '10000000-0000-0000-0000-000000000005');

SET CONSTRAINTS ALL IMMEDIATE;
COMMIT;

DO $$
BEGIN
  IF (SELECT count(*) FROM ledger_transfer_sources WHERE transfer_item_id = '10000000-0000-0000-0000-000000000031') <> 2 THEN
    RAISE EXCEPTION 'FAIL: expected both transfer stages to have typed source links';
  END IF;
  RAISE NOTICE 'PASS: dispatch and receipt stages retain one typed source each';
END;
$$;
