-- A purchase order's receipt status must advance after its receipt ledger source is recorded.
-- Keep commercial/source facts immutable while allowing only valid receiving lifecycle transitions.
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

  IF TG_TABLE_NAME = 'purchase_orders' THEN
    IF OLD.status IS DISTINCT FROM NEW.status THEN
      IF OLD.status NOT IN ('APPROVED', 'ORDERED', 'PARTIALLY_RECEIVED')
         OR NEW.status NOT IN ('PARTIALLY_RECEIVED', 'RECEIVED') THEN
        RAISE EXCEPTION 'A linked purchase order may only advance through its receiving lifecycle'
          USING ERRCODE = '55000';
      END IF;
      excluded_fields := array_append(excluded_fields, 'status');
    END IF;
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
