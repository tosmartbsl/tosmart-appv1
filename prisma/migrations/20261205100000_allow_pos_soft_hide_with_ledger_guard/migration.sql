-- Allow the POS soft-hide metadata to change without weakening ledger immutability.
-- All commercial, cashier, warehouse, and sale facts remain immutable after posting.
DROP TRIGGER IF EXISTS "sales_ledger_source_immutable" ON "sales";

CREATE TRIGGER "sales_ledger_source_immutable"
BEFORE UPDATE OR DELETE ON "sales"
FOR EACH ROW
EXECUTE FUNCTION "protect_linked_ledger_source"(
  'ledger_sale_sources',
  'sale_item_id',
  'sale_items',
  'sale_id',
  'fulfillment_status,hidden_at'
);
