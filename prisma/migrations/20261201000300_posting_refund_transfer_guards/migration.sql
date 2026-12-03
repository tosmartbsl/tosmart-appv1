-- Tighten posting eligibility, transfer stage ordering, and payment/refund serialization.
-- The prior immutable-source and aggregate triggers remain installed and active.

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
  parent_status text;
  entry stock_ledger%ROWTYPE;
BEGIN
  SELECT si.product_id, ri.quantity, r.warehouse_id, si.hpp_snapshot,
         ri.restock, r.status
    INTO source_product, source_quantity, source_warehouse, source_hpp,
         should_restock, parent_status
  FROM return_items ri
  JOIN returns r ON r.store_id = ri.store_id AND r.id = ri.return_id AND r.sale_id = ri.sale_id
  JOIN sale_items si ON si.store_id = ri.store_id AND si.id = ri.sale_item_id AND si.sale_id = ri.sale_id
  WHERE ri.store_id = NEW.store_id AND ri.id = NEW.return_item_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Return source line does not exist' USING ERRCODE = '23503'; END IF;

  PERFORM 1 FROM returns
  WHERE store_id = NEW.store_id
    AND id = (SELECT return_id FROM return_items WHERE store_id = NEW.store_id AND id = NEW.return_item_id)
  FOR UPDATE;
  SELECT status INTO parent_status FROM returns
  WHERE store_id = NEW.store_id
    AND id = (SELECT return_id FROM return_items WHERE store_id = NEW.store_id AND id = NEW.return_item_id);
  IF parent_status IS DISTINCT FROM 'COMPLETED' THEN
    RAISE EXCEPTION 'Only COMPLETED returns may create stock ledger entries (status: %)', parent_status USING ERRCODE = '23514';
  END IF;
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

CREATE OR REPLACE FUNCTION "validate_ledger_adjustment_source"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  source_product uuid;
  source_delta numeric;
  source_warehouse uuid;
  source_hpp numeric;
  parent_status text;
  entry stock_ledger%ROWTYPE;
BEGIN
  SELECT ai.product_id, ai.quantity_delta, a.warehouse_id, ai.hpp_snapshot, a.status
    INTO source_product, source_delta, source_warehouse, source_hpp, parent_status
  FROM inventory_adjustment_items ai
  JOIN inventory_adjustments a ON a.store_id = ai.store_id AND a.id = ai.adjustment_id
  WHERE ai.store_id = NEW.store_id AND ai.id = NEW.inventory_adjustment_item_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Inventory adjustment source line does not exist' USING ERRCODE = '23503'; END IF;

  PERFORM 1 FROM inventory_adjustments
  WHERE store_id = NEW.store_id
    AND id = (SELECT adjustment_id FROM inventory_adjustment_items WHERE store_id = NEW.store_id AND id = NEW.inventory_adjustment_item_id)
  FOR UPDATE;
  SELECT status INTO parent_status FROM inventory_adjustments
  WHERE store_id = NEW.store_id
    AND id = (SELECT adjustment_id FROM inventory_adjustment_items WHERE store_id = NEW.store_id AND id = NEW.inventory_adjustment_item_id);
  IF parent_status IS DISTINCT FROM 'POSTED' THEN
    RAISE EXCEPTION 'Only POSTED inventory adjustments may create stock ledger entries (status: %)', parent_status USING ERRCODE = '23514';
  END IF;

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
  transfer_id uuid;
  transfer_status transfer_status;
  entry stock_ledger%ROWTYPE;
BEGIN
  SELECT ti.product_id, ti.quantity, ti.hpp_snapshot,
         wt.source_warehouse_id, wt.destination_warehouse_id,
         wt.transit_warehouse_id, wt.id, wt.status
    INTO source_product, source_quantity, source_hpp,
         source_warehouse, destination_warehouse,
         transit_warehouse, transfer_id, transfer_status
  FROM warehouse_transfer_items ti
  JOIN warehouse_transfers wt ON wt.store_id = ti.store_id AND wt.id = ti.transfer_id
  WHERE ti.store_id = NEW.store_id AND ti.id = NEW.transfer_item_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Warehouse transfer source line does not exist' USING ERRCODE = '23503'; END IF;

  -- The preceding source-lock trigger takes the item and transfer row locks. Lock
  -- explicitly as well for deployments where trigger names or ordering differ.
  PERFORM 1 FROM warehouse_transfers
  WHERE store_id = NEW.store_id AND id = transfer_id
  FOR UPDATE;
  SELECT status INTO transfer_status FROM warehouse_transfers
  WHERE store_id = NEW.store_id AND id = transfer_id;

  SELECT * INTO entry FROM stock_ledger WHERE store_id = NEW.store_id AND id = NEW.ledger_id;
  IF entry.product_id IS DISTINCT FROM source_product
     OR entry.unit_cost_snapshot IS DISTINCT FROM source_hpp THEN
    RAISE EXCEPTION 'Stock ledger product or cost does not match transfer item %', NEW.transfer_item_id USING ERRCODE = '23514';
  END IF;

  IF NEW.stage = 'DISPATCH_OUT' THEN
    IF transfer_status <> 'DISPATCHED'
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
    IF NOT EXISTS (
      SELECT 1 FROM ledger_transfer_sources dispatch
      WHERE dispatch.store_id = NEW.store_id
        AND dispatch.transfer_item_id = NEW.transfer_item_id
        AND dispatch.stage = 'DISPATCH_OUT'
    ) THEN
      RAISE EXCEPTION 'Transfer item % must have a DISPATCH_OUT source before RECEIVE_IN', NEW.transfer_item_id USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

-- UPDATE takes a row lock before this BEFORE trigger fires. Refund insertion/status
-- transitions take the same payment lock in validate_payment_refund_aggregate,
-- serializing both sides before each aggregate check under READ COMMITTED.
CREATE OR REPLACE FUNCTION "validate_payment_amount_against_succeeded_refunds"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  refunded_amount numeric;
BEGIN
  SELECT COALESCE(sum(amount), 0) INTO refunded_amount
  FROM payment_refunds
  WHERE store_id = NEW.store_id
    AND payment_id = NEW.id
    AND refund_status = 'SUCCEEDED';

  IF refunded_amount > NEW.amount THEN
    RAISE EXCEPTION 'Succeeded refund total (%) exceeds updated payment amount (%) for payment %', refunded_amount, NEW.amount, NEW.id
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "payments_amount_refund_limit"
BEFORE UPDATE OF amount ON "payments"
FOR EACH ROW
WHEN (OLD.amount IS DISTINCT FROM NEW.amount)
EXECUTE FUNCTION "validate_payment_amount_against_succeeded_refunds"();
