ALTER TABLE "sales" ADD COLUMN "hidden_at" TIMESTAMPTZ(6);

CREATE INDEX "sales_store_id_order_type_hidden_at_sold_at_idx"
ON "sales" ("store_id", "order_type", "hidden_at", "sold_at");
