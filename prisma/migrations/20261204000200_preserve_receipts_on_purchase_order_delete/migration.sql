-- Keep posted goods-receipt and stock-ledger records when their purchase order is deleted.
ALTER TABLE "goods_receipts"
  ALTER COLUMN "purchase_order_id" DROP NOT NULL;

ALTER TABLE "goods_receipt_items"
  ALTER COLUMN "purchase_order_item_id" DROP NOT NULL;
