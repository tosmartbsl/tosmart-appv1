-- Once a typed stock-ledger source is recorded, its source facts are immutable.
-- Corrections must be recorded as a new document and compensating ledger entry.
-- Typed source link tables and stock_ledger are already append-only in the prior
-- invariant migration; this migration protects the documents those links attest to.

-- Serialize source-link insertion against edits to both the source item and its
-- parent document. The item row is locked first, then its parent, in a fixed order.
-- The subsequent source validator runs after this trigger (trigger names sort
-- alphabetically), so it validates the same locked version of the source rows.
CREATE OR REPLACE FUNCTION "lock_ledger_source_document"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  item_table text;
  parent_table text;
  parent_fk text;
  item_id uuid;
  parent_id uuid;
  locked_id uuid;
BEGIN
  CASE TG_TABLE_NAME
    WHEN 'ledger_sale_sources' THEN
      item_table := 'sale_items'; parent_table := 'sales'; parent_fk := 'sale_id'; item_id := NEW.sale_item_id;
    WHEN 'ledger_return_sources' THEN
      item_table := 'return_items'; parent_table := 'returns'; parent_fk := 'return_id'; item_id := NEW.return_item_id;
    WHEN 'ledger_receipt_sources' THEN
      item_table := 'goods_receipt_items'; parent_table := 'goods_receipts'; parent_fk := 'goods_receipt_id'; item_id := NEW.goods_receipt_item_id;
    WHEN 'ledger_adjustment_sources' THEN
      item_table := 'inventory_adjustment_items'; parent_table := 'inventory_adjustments'; parent_fk := 'adjustment_id'; item_id := NEW.inventory_adjustment_item_id;
    WHEN 'ledger_transfer_sources' THEN
      item_table := 'warehouse_transfer_items'; parent_table := 'warehouse_transfers'; parent_fk := 'transfer_id'; item_id := NEW.transfer_item_id;
    ELSE
      RAISE EXCEPTION 'Unsupported ledger source table %', TG_TABLE_NAME USING ERRCODE = '55000';
  END CASE;

  EXECUTE format('SELECT %I FROM %I WHERE store_id = $1 AND id = $2 FOR UPDATE', parent_fk, item_table)
    INTO parent_id USING NEW.store_id, item_id;
  IF parent_id IS NULL THEN
    RAISE EXCEPTION 'Ledger source row % does not exist in %', item_id, item_table USING ERRCODE = '23503';
  END IF;

  EXECUTE format('SELECT id FROM %I WHERE store_id = $1 AND id = $2 FOR UPDATE', parent_table)
    INTO locked_id USING NEW.store_id, parent_id;
  IF locked_id IS NULL THEN
    RAISE EXCEPTION 'Ledger source parent % does not exist in %', parent_id, parent_table USING ERRCODE = '23503';
  END IF;

  -- Receipt validation derives its product from the referenced purchase-order item.
  -- Lock it as well so that product identity cannot race source-link validation.
  IF TG_TABLE_NAME = 'ledger_receipt_sources' THEN
    EXECUTE 'SELECT poi.id FROM purchase_order_items poi JOIN goods_receipt_items gri ON gri.store_id = poi.store_id AND gri.purchase_order_item_id = poi.id WHERE gri.store_id = $1 AND gri.id = $2 FOR UPDATE OF poi'
      INTO locked_id USING NEW.store_id, item_id;
    IF locked_id IS NULL THEN
      RAISE EXCEPTION 'Purchase-order item for receipt source % does not exist', item_id USING ERRCODE = '23503';
    END IF;
    EXECUTE 'SELECT po.id FROM purchase_orders po JOIN purchase_order_items poi ON poi.store_id = po.store_id AND poi.purchase_order_id = po.id JOIN goods_receipt_items gri ON gri.store_id = poi.store_id AND gri.purchase_order_item_id = poi.id WHERE gri.store_id = $1 AND gri.id = $2 FOR UPDATE OF po'
      INTO locked_id USING NEW.store_id, item_id;
    IF locked_id IS NULL THEN
      RAISE EXCEPTION 'Purchase-order parent for receipt source % does not exist', item_id USING ERRCODE = '23503';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER "a_ledger_sale_source_lock_document"
BEFORE INSERT ON "ledger_sale_sources"
FOR EACH ROW EXECUTE FUNCTION "lock_ledger_source_document"();
CREATE TRIGGER "a_ledger_return_source_lock_document"
BEFORE INSERT ON "ledger_return_sources"
FOR EACH ROW EXECUTE FUNCTION "lock_ledger_source_document"();
CREATE TRIGGER "a_ledger_receipt_source_lock_document"
BEFORE INSERT ON "ledger_receipt_sources"
FOR EACH ROW EXECUTE FUNCTION "lock_ledger_source_document"();
CREATE TRIGGER "a_ledger_adjustment_source_lock_document"
BEFORE INSERT ON "ledger_adjustment_sources"
FOR EACH ROW EXECUTE FUNCTION "lock_ledger_source_document"();
CREATE TRIGGER "a_ledger_transfer_source_lock_document"
BEFORE INSERT ON "ledger_transfer_sources"
FOR EACH ROW EXECUTE FUNCTION "lock_ledger_source_document"();

-- Shared guard for source items, their parent documents, and receipt product identity.
-- A row-level UPDATE/DELETE already holds a row lock before this trigger runs. The
-- source-link trigger above takes the same lock before inserting its link, making
-- the check and link creation serializable with respect to edits under READ COMMITTED.
CREATE OR REPLACE FUNCTION "protect_linked_ledger_source"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  link_table text := TG_ARGV[0];
  link_source_fk text := TG_ARGV[1];
  item_table text := TG_ARGV[2];
  item_parent_fk text := TG_ARGV[3];
  excluded_fields text[] := string_to_array(TG_ARGV[4], ',');
  linked boolean;
  old_values jsonb;
  new_values jsonb;
BEGIN
  IF TG_TABLE_NAME = 'purchase_orders' THEN
    SELECT EXISTS (
      SELECT 1
      FROM ledger_receipt_sources l
      JOIN goods_receipt_items gri ON gri.store_id = l.store_id AND gri.id = l.goods_receipt_item_id
      JOIN purchase_order_items poi ON poi.store_id = gri.store_id AND poi.id = gri.purchase_order_item_id
      WHERE poi.store_id = OLD.store_id AND poi.purchase_order_id = OLD.id
    ) INTO linked;
  ELSIF item_table = '' THEN
    EXECUTE format('SELECT EXISTS (SELECT 1 FROM %I WHERE store_id = $1 AND %I = $2)', link_table, link_source_fk)
      INTO linked USING OLD.store_id, OLD.id;
  ELSE
    EXECUTE format(
      'SELECT EXISTS (SELECT 1 FROM %I l JOIN %I i ON i.store_id = l.store_id AND i.id = l.%I WHERE i.store_id = $1 AND i.%I = $2)',
      link_table, item_table, link_source_fk, item_parent_fk
    ) INTO linked USING OLD.store_id, OLD.id;
  END IF;

  IF NOT linked THEN
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION '% row % is referenced by a stock ledger source and cannot be deleted; use a compensating transaction', TG_TABLE_NAME, OLD.id
      USING ERRCODE = '55000';
  END IF;

  IF TG_TABLE_NAME = 'warehouse_transfers' THEN
    IF OLD.status IS DISTINCT FROM NEW.status THEN
      IF OLD.status <> 'DISPATCHED' OR NEW.status <> 'RECEIVED' THEN
        RAISE EXCEPTION 'A linked warehouse transfer may only advance from DISPATCHED to RECEIVED'
          USING ERRCODE = '55000';
      END IF;
    ELSIF OLD.received_by_user_id IS DISTINCT FROM NEW.received_by_user_id
      OR OLD.received_at IS DISTINCT FROM NEW.received_at THEN
      RAISE EXCEPTION 'Receipt metadata on a linked warehouse transfer may only change during DISPATCHED to RECEIVED'
        USING ERRCODE = '55000';
    END IF;
  END IF;

  old_values := to_jsonb(OLD) - excluded_fields;
  new_values := to_jsonb(NEW) - excluded_fields;
  IF old_values IS DISTINCT FROM new_values THEN
    RAISE EXCEPTION '% row % is immutable after a stock ledger source is recorded; create a correcting document and compensating ledger entry', TG_TABLE_NAME, OLD.id
      USING ERRCODE = '55000';
  END IF;
  RETURN NEW;
END;
$$;

-- Child source rows. Sale returned_quantity remains mutable for the return aggregate;
-- it is not part of the original SALE_OUT ledger event.
CREATE TRIGGER "sale_items_ledger_source_immutable"
BEFORE UPDATE OR DELETE ON "sale_items"
FOR EACH ROW EXECUTE FUNCTION "protect_linked_ledger_source"('ledger_sale_sources', 'sale_item_id', '', '', 'returned_quantity');
CREATE TRIGGER "return_items_ledger_source_immutable"
BEFORE UPDATE OR DELETE ON "return_items"
FOR EACH ROW EXECUTE FUNCTION "protect_linked_ledger_source"('ledger_return_sources', 'return_item_id', '', '', '');
CREATE TRIGGER "goods_receipt_items_ledger_source_immutable"
BEFORE UPDATE OR DELETE ON "goods_receipt_items"
FOR EACH ROW EXECUTE FUNCTION "protect_linked_ledger_source"('ledger_receipt_sources', 'goods_receipt_item_id', '', '', '');
CREATE TRIGGER "inventory_adjustment_items_ledger_source_immutable"
BEFORE UPDATE OR DELETE ON "inventory_adjustment_items"
FOR EACH ROW EXECUTE FUNCTION "protect_linked_ledger_source"('ledger_adjustment_sources', 'inventory_adjustment_item_id', '', '', '');
CREATE TRIGGER "warehouse_transfer_items_ledger_source_immutable"
BEFORE UPDATE OR DELETE ON "warehouse_transfer_items"
FOR EACH ROW EXECUTE FUNCTION "protect_linked_ledger_source"('ledger_transfer_sources', 'transfer_item_id', '', '', '');

-- A receipt source's product identity is inherited from purchase_order_items.
-- quantity_received is an aggregate maintained as further receipts are posted.
CREATE TRIGGER "purchase_order_items_ledger_source_immutable"
BEFORE UPDATE OR DELETE ON "purchase_order_items"
FOR EACH ROW EXECUTE FUNCTION "protect_linked_ledger_source"('ledger_receipt_sources', 'goods_receipt_item_id', 'goods_receipt_items', 'purchase_order_item_id', 'quantity_received');
CREATE TRIGGER "purchase_orders_ledger_source_immutable"
BEFORE UPDATE OR DELETE ON "purchase_orders"
FOR EACH ROW EXECUTE FUNCTION "protect_linked_ledger_source"('', '', '', '', '');

-- Parent document facts used to interpret a linked source are immutable as well.
-- Sale fulfillment status may progress independently; sale status and commercial,
-- cashier, and warehouse facts remain fixed after an inventory event exists.
CREATE TRIGGER "sales_ledger_source_immutable"
BEFORE UPDATE OR DELETE ON "sales"
FOR EACH ROW EXECUTE FUNCTION "protect_linked_ledger_source"('ledger_sale_sources', 'sale_item_id', 'sale_items', 'sale_id', 'fulfillment_status');
CREATE TRIGGER "returns_ledger_source_immutable"
BEFORE UPDATE OR DELETE ON "returns"
FOR EACH ROW EXECUTE FUNCTION "protect_linked_ledger_source"('ledger_return_sources', 'return_item_id', 'return_items', 'return_id', '');
CREATE TRIGGER "goods_receipts_ledger_source_immutable"
BEFORE UPDATE OR DELETE ON "goods_receipts"
FOR EACH ROW EXECUTE FUNCTION "protect_linked_ledger_source"('ledger_receipt_sources', 'goods_receipt_item_id', 'goods_receipt_items', 'goods_receipt_id', '');
CREATE TRIGGER "inventory_adjustments_ledger_source_immutable"
BEFORE UPDATE OR DELETE ON "inventory_adjustments"
FOR EACH ROW EXECUTE FUNCTION "protect_linked_ledger_source"('ledger_adjustment_sources', 'inventory_adjustment_item_id', 'inventory_adjustment_items', 'adjustment_id', '');
CREATE TRIGGER "warehouse_transfers_ledger_source_immutable"
BEFORE UPDATE OR DELETE ON "warehouse_transfers"
FOR EACH ROW EXECUTE FUNCTION "protect_linked_ledger_source"('ledger_transfer_sources', 'transfer_item_id', 'warehouse_transfer_items', 'transfer_id', 'status,received_by_user_id,received_at');

-- typed ledger source links and stock_ledger rows are already protected by
-- reject_append_only_mutation() from 20261201000100_postgres_invariants. The
-- deferred exactly-one-source constraint remains in force for each ledger row.
