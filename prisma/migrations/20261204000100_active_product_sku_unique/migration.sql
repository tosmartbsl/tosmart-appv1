-- Allow SKU reuse after a product is soft-deleted while keeping active SKUs unique per store.
-- Existing full unique index also covered inactive products and blocked legitimate SKU reuse.
DROP INDEX IF EXISTS "products_store_sku_lower_key";

CREATE UNIQUE INDEX "products_store_sku_lower_key"
  ON "products" ("store_id", lower("sku"))
  WHERE "is_active" = true;
