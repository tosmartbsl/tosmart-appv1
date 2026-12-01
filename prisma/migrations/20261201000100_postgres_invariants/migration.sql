-- Custom PostgreSQL invariants for the Tosmart Phase 1 schema.
-- This file is prepared for review and is NOT applied to the connected Neon database.

-- Exactly one active role per user. Role matrix contents remain seeded/managed separately.
CREATE UNIQUE INDEX "user_roles_one_active_role_per_user_key"
  ON "user_roles" ("store_id", "user_id")
  WHERE "revoked_at" IS NULL;

-- A cashier may have at most one open session, independent of the register.
CREATE UNIQUE INDEX "cash_sessions_one_open_per_cashier_key"
  ON "cash_sessions" ("store_id", "user_id")
  WHERE "status" = 'OPEN';

-- One active transit warehouse per store.
CREATE UNIQUE INDEX "warehouses_one_active_transit_per_store_key"
  ON "warehouses" ("store_id")
  WHERE "is_transit" AND "is_active";

-- SKU uniqueness is case-insensitive within a store.
CREATE UNIQUE INDEX "products_store_sku_lower_key"
  ON "products" ("store_id", lower("sku"));

ALTER TABLE "products"
  ADD CONSTRAINT "products_hpp_nonnegative_check" CHECK ("hpp" >= 0),
  ADD CONSTRAINT "products_sale_price_nonnegative_check" CHECK ("sale_price" >= 0),
  ADD CONSTRAINT "products_minimum_stock_nonnegative_check" CHECK ("minimum_stock" >= 0);

ALTER TABLE "product_purchase_units"
  ADD CONSTRAINT "product_purchase_units_factor_positive_check" CHECK ("factor_to_base" > 0);

ALTER TABLE "stock_balances"
  ADD CONSTRAINT "stock_balances_quantity_nonnegative_check" CHECK ("quantity" >= 0);

ALTER TABLE "stock_ledger"
  ADD CONSTRAINT "stock_ledger_counter_warehouse_check"
  CHECK (
    ("movement_type" IN ('TRANSFER_DISPATCH', 'TRANSFER_RECEIPT') AND "counter_warehouse_id" IS NOT NULL AND "counter_warehouse_id" <> "warehouse_id")
    OR
    ("movement_type" NOT IN ('TRANSFER_DISPATCH', 'TRANSFER_RECEIPT') AND "counter_warehouse_id" IS NULL)
  );

ALTER TABLE "warehouse_transfers"
  ADD CONSTRAINT "warehouse_transfers_distinct_locations_check"
  CHECK (
    "source_warehouse_id" <> "destination_warehouse_id"
    AND "source_warehouse_id" <> "transit_warehouse_id"
    AND "destination_warehouse_id" <> "transit_warehouse_id"
  );

ALTER TABLE "sales"
  ADD CONSTRAINT "sales_order_fulfillment_check"
  CHECK (
    ("order_type" = 'POS' AND "fulfillment_status" IS NULL)
    OR
    ("order_type" = 'TOSCO' AND "fulfillment_status" IS NOT NULL)
  ),
  ADD CONSTRAINT "sales_amounts_nonnegative_check"
  CHECK ("subtotal" >= 0 AND "discount_total" >= 0 AND "tax_total" >= 0 AND "total" >= 0);

ALTER TABLE "sale_items"
  ADD CONSTRAINT "sale_items_positive_quantity_check" CHECK ("quantity" > 0),
  ADD CONSTRAINT "sale_items_returned_quantity_check" CHECK ("returned_quantity" >= 0 AND "returned_quantity" <= "quantity"),
  ADD CONSTRAINT "sale_items_prices_nonnegative_check" CHECK ("unit_price" >= 0 AND "hpp_snapshot" >= 0 AND "line_total" >= 0);

ALTER TABLE "payments"
  ADD CONSTRAINT "payments_amount_positive_check" CHECK ("amount" > 0),
  ADD CONSTRAINT "payments_change_nonnegative_check" CHECK ("change_amount" >= 0);

ALTER TABLE "return_items"
  ADD CONSTRAINT "return_items_positive_quantity_check" CHECK ("quantity" > 0),
  ADD CONSTRAINT "return_items_price_nonnegative_check" CHECK ("unit_price_snapshot" >= 0);

ALTER TABLE "payment_refunds"
  ADD CONSTRAINT "payment_refunds_amount_positive_check" CHECK ("amount" > 0);

ALTER TABLE "purchase_order_items"
  ADD CONSTRAINT "purchase_order_items_quantities_check" CHECK ("quantity_ordered" > 0 AND "quantity_received" >= 0 AND "quantity_received" <= "quantity_ordered"),
  ADD CONSTRAINT "purchase_order_items_factor_positive_check" CHECK ("conversion_factor" > 0),
  ADD CONSTRAINT "purchase_order_items_prices_nonnegative_check" CHECK ("unit_price_purchase" >= 0 AND "line_total" >= 0);

ALTER TABLE "goods_receipt_items"
  ADD CONSTRAINT "goods_receipt_items_quantities_positive_check"
  CHECK (
    "quantity_purchase_unit" > 0
    AND "conversion_factor_snapshot" > 0
    AND "quantity_base_unit" > 0
  ),
  ADD CONSTRAINT "goods_receipt_items_actual_cost_nonnegative_check"
  CHECK ("unit_cost_purchase_actual" >= 0 AND "unit_cost_base_actual" >= 0),
  ADD CONSTRAINT "goods_receipt_items_base_quantity_matches_check"
  CHECK ("quantity_base_unit" = round("quantity_purchase_unit" * "conversion_factor_snapshot", 3)),
  ADD CONSTRAINT "goods_receipt_items_base_cost_matches_check"
  CHECK ("unit_cost_base_actual" = round("unit_cost_purchase_actual" / "conversion_factor_snapshot", 6));

ALTER TABLE "inventory_adjustment_items"
  ADD CONSTRAINT "inventory_adjustment_items_quantities_check"
  CHECK ("system_quantity" >= 0 AND "counted_quantity" >= 0 AND "quantity_delta" = "counted_quantity" - "system_quantity"),
  ADD CONSTRAINT "inventory_adjustment_items_hpp_nonnegative_check" CHECK ("hpp_snapshot" >= 0);

ALTER TABLE "warehouse_transfer_items"
  ADD CONSTRAINT "warehouse_transfer_items_positive_quantity_check" CHECK ("quantity" > 0),
  ADD CONSTRAINT "warehouse_transfer_items_hpp_nonnegative_check" CHECK ("hpp_snapshot" >= 0);

ALTER TABLE "expenses"
  ADD CONSTRAINT "expenses_amount_positive_check" CHECK ("amount" > 0);

-- The Session FK is generated by Prisma as a composite FK over
-- (store_id, cash_session_id, cashier_user_id) -> (store_id, id, user_id).
-- Status OPEN is checked and locked transactionally at checkout, not by this FK.

-- A transfer ledger row is a paired location movement: quantity_delta is the
-- signed change at warehouse_id and the counter warehouse gets its negation.
-- DISPATCH_OUT moves source -> transit; RECEIVE_IN moves transit -> destination.
-- The unique (store_id, transfer_item_id, stage) index is generated from Prisma.

CREATE OR REPLACE FUNCTION "reject_append_only_mutation"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION '% is append-only; corrections require a new compensating entry', TG_TABLE_NAME
    USING ERRCODE = '55000';
END;
$$;

DO $$
DECLARE
  table_name text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY[
    'stock_ledger',
    'ledger_sale_sources',
    'ledger_return_sources',
    'ledger_receipt_sources',
    'ledger_adjustment_sources',
    'ledger_transfer_sources'
  ] LOOP
    EXECUTE format(
      'CREATE TRIGGER %I BEFORE UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION "reject_append_only_mutation"()',
      table_name || '_append_only_row', table_name
    );
    EXECUTE format(
      'CREATE TRIGGER %I BEFORE TRUNCATE ON %I FOR EACH STATEMENT EXECUTE FUNCTION "reject_append_only_mutation"()',
      table_name || '_append_only_truncate', table_name
    );
  END LOOP;
END;
$$;

-- The source-specific FK tables prove that each source row exists. These
-- deferred triggers additionally require exactly one source subtype per ledger
-- entry at transaction commit. Insert the ledger row before its source link within
-- a transaction because the source-specific validator reads the ledger row.
CREATE OR REPLACE FUNCTION "assert_stock_ledger_exactly_one_source"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  target_ledger_id uuid;
  source_count integer;
BEGIN
  IF TG_TABLE_NAME = 'stock_ledger' THEN
    target_ledger_id := NEW.id;
  ELSE
    target_ledger_id := NEW.ledger_id;
  END IF;

  SELECT count(*) INTO source_count
  FROM (
    SELECT ledger_id FROM ledger_sale_sources WHERE ledger_id = target_ledger_id
    UNION ALL
    SELECT ledger_id FROM ledger_return_sources WHERE ledger_id = target_ledger_id
    UNION ALL
    SELECT ledger_id FROM ledger_receipt_sources WHERE ledger_id = target_ledger_id
    UNION ALL
    SELECT ledger_id FROM ledger_adjustment_sources WHERE ledger_id = target_ledger_id
    UNION ALL
    SELECT ledger_id FROM ledger_transfer_sources WHERE ledger_id = target_ledger_id
  ) AS ledger_sources;

  IF source_count <> 1 THEN
    RAISE EXCEPTION 'Stock ledger % must have exactly one valid source relation; found %', target_ledger_id, source_count
      USING ERRCODE = '23514';
  END IF;
  RETURN NULL;
END;
$$;

CREATE CONSTRAINT TRIGGER "stock_ledger_exactly_one_source_check"
AFTER INSERT ON "stock_ledger"
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW EXECUTE FUNCTION "assert_stock_ledger_exactly_one_source"();

CREATE CONSTRAINT TRIGGER "ledger_sale_source_exactly_one_check"
AFTER INSERT ON "ledger_sale_sources"
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW EXECUTE FUNCTION "assert_stock_ledger_exactly_one_source"();
CREATE CONSTRAINT TRIGGER "ledger_return_source_exactly_one_check"
AFTER INSERT ON "ledger_return_sources"
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW EXECUTE FUNCTION "assert_stock_ledger_exactly_one_source"();
CREATE CONSTRAINT TRIGGER "ledger_receipt_source_exactly_one_check"
AFTER INSERT ON "ledger_receipt_sources"
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW EXECUTE FUNCTION "assert_stock_ledger_exactly_one_source"();
CREATE CONSTRAINT TRIGGER "ledger_adjustment_source_exactly_one_check"
AFTER INSERT ON "ledger_adjustment_sources"
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW EXECUTE FUNCTION "assert_stock_ledger_exactly_one_source"();
CREATE CONSTRAINT TRIGGER "ledger_transfer_source_exactly_one_check"
AFTER INSERT ON "ledger_transfer_sources"
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW EXECUTE FUNCTION "assert_stock_ledger_exactly_one_source"();

-- Validate source event fields against the actual source document line.
CREATE OR REPLACE FUNCTION "validate_ledger_sale_source"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  source_product uuid;
  source_quantity numeric;
  source_warehouse uuid;
  source_hpp numeric;
  entry stock_ledger%ROWTYPE;
BEGIN
  SELECT si.product_id, si.quantity, s.warehouse_id, si.hpp_snapshot
    INTO source_product, source_quantity, source_warehouse, source_hpp
  FROM sale_items si
  JOIN sales s ON s.store_id = si.store_id AND s.id = si.sale_id
  WHERE si.store_id = NEW.store_id AND si.id = NEW.sale_item_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Sale source line does not exist' USING ERRCODE = '23503'; END IF;

  SELECT * INTO entry FROM stock_ledger WHERE store_id = NEW.store_id AND id = NEW.ledger_id;
  IF entry.product_id IS DISTINCT FROM source_product
     OR entry.warehouse_id IS DISTINCT FROM source_warehouse
     OR entry.counter_warehouse_id IS NOT NULL
     OR entry.quantity_delta IS DISTINCT FROM -source_quantity
     OR entry.movement_type <> 'SALE_OUT'
     OR entry.unit_cost_snapshot IS DISTINCT FROM source_hpp THEN
    RAISE EXCEPTION 'Stock ledger fields do not match sale item %', NEW.sale_item_id USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER "ledger_sale_source_validate"
BEFORE INSERT ON "ledger_sale_sources"
FOR EACH ROW EXECUTE FUNCTION "validate_ledger_sale_source"();

CREATE OR REPLACE FUNCTION "validate_ledger_return_source"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  source_product uuid;
  source_quantity numeric;
  source_warehouse uuid;
  source_hpp numeric;
  should_restock boolean;
  entry stock_ledger%ROWTYPE;
BEGIN
  SELECT si.product_id, ri.quantity, r.warehouse_id, si.hpp_snapshot, ri.restock
    INTO source_product, source_quantity, source_warehouse, source_hpp, should_restock
  FROM return_items ri
  JOIN returns r ON r.store_id = ri.store_id AND r.id = ri.return_id AND r.sale_id = ri.sale_id
  JOIN sale_items si ON si.store_id = ri.store_id AND si.id = ri.sale_item_id AND si.sale_id = ri.sale_id
  WHERE ri.store_id = NEW.store_id AND ri.id = NEW.return_item_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Return source line does not exist' USING ERRCODE = '23503'; END IF;
  IF NOT should_restock THEN RAISE EXCEPTION 'A non-restocked return item cannot create a stock ledger entry' USING ERRCODE = '23514'; END IF;

  SELECT * INTO entry FROM stock_ledger WHERE store_id = NEW.store_id AND id = NEW.ledger_id;
  IF entry.product_id IS DISTINCT FROM source_product
     OR entry.warehouse_id IS DISTINCT FROM source_warehouse
     OR entry.counter_warehouse_id IS NOT NULL
     OR entry.quantity_delta IS DISTINCT FROM source_quantity
     OR entry.movement_type <> 'RETURN_IN'
     OR entry.unit_cost_snapshot IS DISTINCT FROM source_hpp THEN
    RAISE EXCEPTION 'Stock ledger fields do not match return item %', NEW.return_item_id USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER "ledger_return_source_validate"
BEFORE INSERT ON "ledger_return_sources"
FOR EACH ROW EXECUTE FUNCTION "validate_ledger_return_source"();

CREATE OR REPLACE FUNCTION "validate_ledger_receipt_source"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  source_product uuid;
  source_quantity numeric;
  source_warehouse uuid;
  source_cost numeric;
  entry stock_ledger%ROWTYPE;
BEGIN
  SELECT poi.product_id, gri.quantity_base_unit, gr.warehouse_id, gri.unit_cost_base_actual
    INTO source_product, source_quantity, source_warehouse, source_cost
  FROM goods_receipt_items gri
  JOIN goods_receipts gr ON gr.store_id = gri.store_id AND gr.id = gri.goods_receipt_id
  JOIN purchase_order_items poi ON poi.store_id = gri.store_id AND poi.id = gri.purchase_order_item_id
  WHERE gri.store_id = NEW.store_id AND gri.id = NEW.goods_receipt_item_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Goods receipt source line does not exist' USING ERRCODE = '23503'; END IF;

  SELECT * INTO entry FROM stock_ledger WHERE store_id = NEW.store_id AND id = NEW.ledger_id;
  IF entry.product_id IS DISTINCT FROM source_product
     OR entry.warehouse_id IS DISTINCT FROM source_warehouse
     OR entry.counter_warehouse_id IS NOT NULL
     OR entry.quantity_delta IS DISTINCT FROM source_quantity
     OR entry.movement_type <> 'RECEIPT_IN'
     OR entry.unit_cost_snapshot IS DISTINCT FROM source_cost THEN
    RAISE EXCEPTION 'Stock ledger fields do not match goods receipt item %', NEW.goods_receipt_item_id USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER "ledger_receipt_source_validate"
BEFORE INSERT ON "ledger_receipt_sources"
FOR EACH ROW EXECUTE FUNCTION "validate_ledger_receipt_source"();

CREATE OR REPLACE FUNCTION "validate_ledger_adjustment_source"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  source_product uuid;
  source_delta numeric;
  source_warehouse uuid;
  source_hpp numeric;
  entry stock_ledger%ROWTYPE;
BEGIN
  SELECT ai.product_id, ai.quantity_delta, a.warehouse_id, ai.hpp_snapshot
    INTO source_product, source_delta, source_warehouse, source_hpp
  FROM inventory_adjustment_items ai
  JOIN inventory_adjustments a ON a.store_id = ai.store_id AND a.id = ai.adjustment_id
  WHERE ai.store_id = NEW.store_id AND ai.id = NEW.inventory_adjustment_item_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Inventory adjustment source line does not exist' USING ERRCODE = '23503'; END IF;

  SELECT * INTO entry FROM stock_ledger WHERE store_id = NEW.store_id AND id = NEW.ledger_id;
  IF entry.product_id IS DISTINCT FROM source_product
     OR entry.warehouse_id IS DISTINCT FROM source_warehouse
     OR entry.counter_warehouse_id IS NOT NULL
     OR entry.quantity_delta IS DISTINCT FROM source_delta
     OR entry.movement_type <> 'ADJUSTMENT'
     OR entry.unit_cost_snapshot IS DISTINCT FROM source_hpp THEN
    RAISE EXCEPTION 'Stock ledger fields do not match adjustment item %', NEW.inventory_adjustment_item_id USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER "ledger_adjustment_source_validate"
BEFORE INSERT ON "ledger_adjustment_sources"
FOR EACH ROW EXECUTE FUNCTION "validate_ledger_adjustment_source"();

CREATE OR REPLACE FUNCTION "validate_ledger_transfer_source"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  source_product uuid;
  source_quantity numeric;
  source_hpp numeric;
  source_warehouse uuid;
  destination_warehouse uuid;
  transit_warehouse uuid;
  transfer_status transfer_status;
  entry stock_ledger%ROWTYPE;
BEGIN
  SELECT ti.product_id, ti.quantity, ti.hpp_snapshot,
         wt.source_warehouse_id, wt.destination_warehouse_id,
         wt.transit_warehouse_id, wt.status
    INTO source_product, source_quantity, source_hpp,
         source_warehouse, destination_warehouse,
         transit_warehouse, transfer_status
  FROM warehouse_transfer_items ti
  JOIN warehouse_transfers wt ON wt.store_id = ti.store_id AND wt.id = ti.transfer_id
  WHERE ti.store_id = NEW.store_id AND ti.id = NEW.transfer_item_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Warehouse transfer source line does not exist' USING ERRCODE = '23503'; END IF;

  SELECT * INTO entry FROM stock_ledger WHERE store_id = NEW.store_id AND id = NEW.ledger_id;
  IF entry.product_id IS DISTINCT FROM source_product
     OR entry.unit_cost_snapshot IS DISTINCT FROM source_hpp THEN
    RAISE EXCEPTION 'Stock ledger product or cost does not match transfer item %', NEW.transfer_item_id USING ERRCODE = '23514';
  END IF;

  IF NEW.stage = 'DISPATCH_OUT' THEN
    IF transfer_status NOT IN ('DISPATCHED', 'RECEIVED')
       OR entry.movement_type <> 'TRANSFER_DISPATCH'
       OR entry.warehouse_id IS DISTINCT FROM source_warehouse
       OR entry.counter_warehouse_id IS DISTINCT FROM transit_warehouse
       OR entry.quantity_delta IS DISTINCT FROM -source_quantity THEN
      RAISE EXCEPTION 'Invalid dispatch ledger event for transfer item %', NEW.transfer_item_id USING ERRCODE = '23514';
    END IF;
  ELSE
    IF transfer_status <> 'RECEIVED'
       OR entry.movement_type <> 'TRANSFER_RECEIPT'
       OR entry.warehouse_id IS DISTINCT FROM transit_warehouse
       OR entry.counter_warehouse_id IS DISTINCT FROM destination_warehouse
       OR entry.quantity_delta IS DISTINCT FROM -source_quantity THEN
      RAISE EXCEPTION 'Invalid receipt ledger event for transfer item %', NEW.transfer_item_id USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER "ledger_transfer_source_validate"
BEFORE INSERT ON "ledger_transfer_sources"
FOR EACH ROW EXECUTE FUNCTION "validate_ledger_transfer_source"();

-- Return quantity capacity is checked under a row lock on the original sale
-- item. This protects concurrent partial returns from exceeding sold quantity.
CREATE OR REPLACE FUNCTION "validate_return_item_aggregate"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  sold_quantity numeric;
  returned_quantity numeric;
  parent_status text;
BEGIN
  IF TG_OP = 'UPDATE' AND (
    OLD.store_id IS DISTINCT FROM NEW.store_id
    OR OLD.sale_id IS DISTINCT FROM NEW.sale_id
    OR OLD.return_id IS DISTINCT FROM NEW.return_id
    OR OLD.sale_item_id IS DISTINCT FROM NEW.sale_item_id
  ) THEN
    RAISE EXCEPTION 'Return item identity is immutable' USING ERRCODE = '55000';
  END IF;

  SELECT quantity INTO sold_quantity
  FROM sale_items
  WHERE store_id = NEW.store_id AND id = NEW.sale_item_id
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Original sale item does not exist' USING ERRCODE = '23503'; END IF;

  SELECT r.status INTO parent_status
  FROM returns r
  WHERE r.store_id = NEW.store_id AND r.id = NEW.return_id AND r.sale_id = NEW.sale_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Return header does not exist' USING ERRCODE = '23503'; END IF;

  SELECT COALESCE(sum(ri.quantity), 0) INTO returned_quantity
  FROM return_items ri
  JOIN returns r ON r.store_id = ri.store_id AND r.id = ri.return_id AND r.sale_id = ri.sale_id
  WHERE ri.store_id = NEW.store_id
    AND ri.sale_item_id = NEW.sale_item_id
    AND r.status <> 'VOIDED'
    AND (TG_OP <> 'UPDATE' OR ri.id <> NEW.id);

  IF parent_status <> 'VOIDED' THEN
    returned_quantity := returned_quantity + NEW.quantity;
  END IF;
  IF returned_quantity > sold_quantity THEN
    RAISE EXCEPTION 'Return quantity (%) exceeds sold quantity (%) for sale item %', returned_quantity, sold_quantity, NEW.sale_item_id
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER "return_items_aggregate_capacity"
BEFORE INSERT OR UPDATE ON "return_items"
FOR EACH ROW EXECUTE FUNCTION "validate_return_item_aggregate"();

-- Re-activating a previously voided return also rechecks aggregate quantities.
CREATE OR REPLACE FUNCTION "validate_return_header_status_aggregate"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  current_item record;
  sold_quantity numeric;
  other_returned numeric;
  this_returned numeric;
BEGIN
  IF OLD.status = 'VOIDED' AND NEW.status <> 'VOIDED' THEN
    FOR current_item IN
      SELECT DISTINCT sale_item_id
      FROM return_items
      WHERE store_id = NEW.store_id AND return_id = NEW.id
      ORDER BY sale_item_id
    LOOP
      SELECT quantity INTO sold_quantity
      FROM sale_items
      WHERE store_id = NEW.store_id AND id = current_item.sale_item_id
      FOR UPDATE;

      SELECT COALESCE(sum(ri.quantity), 0) INTO other_returned
      FROM return_items ri
      JOIN returns r ON r.store_id = ri.store_id AND r.id = ri.return_id AND r.sale_id = ri.sale_id
      WHERE ri.store_id = NEW.store_id
        AND ri.sale_item_id = current_item.sale_item_id
        AND r.id <> NEW.id
        AND r.status <> 'VOIDED';

      SELECT COALESCE(sum(quantity), 0) INTO this_returned
      FROM return_items
      WHERE store_id = NEW.store_id AND return_id = NEW.id AND sale_item_id = current_item.sale_item_id;

      IF other_returned + this_returned > sold_quantity THEN
        RAISE EXCEPTION 'Reactivating return % exceeds sold quantity for sale item %', NEW.id, current_item.sale_item_id
          USING ERRCODE = '23514';
      END IF;
    END LOOP;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER "returns_status_aggregate_capacity"
BEFORE UPDATE OF status ON "returns"
FOR EACH ROW EXECUTE FUNCTION "validate_return_header_status_aggregate"();

-- Refund amounts are aggregated only for successful refunds and bounded by the
-- source payment. Locking the payment serializes concurrent refund attempts.
CREATE OR REPLACE FUNCTION "validate_payment_refund_aggregate"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  payment_amount numeric;
  refunded_amount numeric;
BEGIN
  IF TG_OP = 'UPDATE' AND (
    OLD.store_id IS DISTINCT FROM NEW.store_id
    OR OLD.sale_id IS DISTINCT FROM NEW.sale_id
    OR OLD.payment_id IS DISTINCT FROM NEW.payment_id
  ) THEN
    RAISE EXCEPTION 'Refund payment identity is immutable' USING ERRCODE = '55000';
  END IF;

  SELECT amount INTO payment_amount
  FROM payments
  WHERE store_id = NEW.store_id AND id = NEW.payment_id AND sale_id = NEW.sale_id
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Source payment does not exist' USING ERRCODE = '23503'; END IF;

  SELECT COALESCE(sum(amount), 0) INTO refunded_amount
  FROM payment_refunds
  WHERE store_id = NEW.store_id
    AND payment_id = NEW.payment_id
    AND refund_status = 'SUCCEEDED'
    AND (TG_OP <> 'UPDATE' OR id <> NEW.id);

  IF NEW.refund_status = 'SUCCEEDED' THEN
    refunded_amount := refunded_amount + NEW.amount;
  END IF;
  IF refunded_amount > payment_amount THEN
    RAISE EXCEPTION 'Refund total (%) exceeds payment amount (%) for payment %', refunded_amount, payment_amount, NEW.payment_id
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER "payment_refunds_aggregate_limit"
BEFORE INSERT OR UPDATE ON "payment_refunds"
FOR EACH ROW EXECUTE FUNCTION "validate_payment_refund_aggregate"();

-- A warehouse marked as transit must be active for any transfer that references
-- it; application transaction logic still owns stock posting and HPP calculation.
CREATE OR REPLACE FUNCTION "validate_transfer_warehouse_roles"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  transit_is_active boolean;
  source_is_transit boolean;
  destination_is_transit boolean;
BEGIN
  SELECT is_transit AND is_active INTO transit_is_active
  FROM warehouses
  WHERE store_id = NEW.store_id AND id = NEW.transit_warehouse_id;
  SELECT is_transit INTO source_is_transit
  FROM warehouses
  WHERE store_id = NEW.store_id AND id = NEW.source_warehouse_id;
  SELECT is_transit INTO destination_is_transit
  FROM warehouses
  WHERE store_id = NEW.store_id AND id = NEW.destination_warehouse_id;

  IF transit_is_active IS DISTINCT FROM true
     OR source_is_transit IS DISTINCT FROM false
     OR destination_is_transit IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'Transfer requires an active transit warehouse and non-transit source/destination warehouses'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER "warehouse_transfers_validate_locations"
BEFORE INSERT OR UPDATE OF source_warehouse_id, destination_warehouse_id, transit_warehouse_id
ON "warehouse_transfers"
FOR EACH ROW EXECUTE FUNCTION "validate_transfer_warehouse_roles"();

-- Receipt HPP is intentionally not a per-row trigger. On posting, the later
-- transactional application operation must aggregate Q and C by product across
-- all receipt lines, lock products in deterministic id order, read pre-receipt
-- stock S across every warehouse, then apply (S*H+C)/(S+Q) when S>0 or C/Q
-- when S<=0. This migration defines storage/invariants only and does not mutate
-- HPP or apply a receipt by itself.
