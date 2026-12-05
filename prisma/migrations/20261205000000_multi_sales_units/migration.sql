CREATE TABLE "product_sale_units" (
  "id" UUID NOT NULL,
  "store_id" UUID NOT NULL,
  "product_id" UUID NOT NULL,
  "unit_id" UUID NOT NULL,
  "factor_to_base" DECIMAL(18,6) NOT NULL,
  "sale_price" DECIMAL(18,2) NOT NULL,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "product_sale_units_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "product_sale_units_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "product_sale_units_store_id_product_id_fkey" FOREIGN KEY ("store_id", "product_id") REFERENCES "products"("store_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "product_sale_units_store_id_unit_id_fkey" FOREIGN KEY ("store_id", "unit_id") REFERENCES "units"("store_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "product_sale_units_store_id_id_key" ON "product_sale_units"("store_id", "id");
CREATE UNIQUE INDEX "product_sale_units_store_id_product_id_unit_id_key" ON "product_sale_units"("store_id", "product_id", "unit_id");
CREATE INDEX "product_sale_units_store_id_product_id_is_active_idx" ON "product_sale_units"("store_id", "product_id", "is_active");
ALTER TABLE "sale_items" ADD COLUMN "conversion_factor_snapshot" DECIMAL(18,6) NOT NULL DEFAULT 1;
ALTER TABLE "sale_items" ADD COLUMN "quantity_base_unit" DECIMAL(18,3) NOT NULL DEFAULT 0;
UPDATE "sale_items" SET "quantity_base_unit" = "quantity";
