-- Super Admin-only history deletion with immutable audit and stock reversals.
CREATE TABLE "sale_cancellations" (
    "id" UUID NOT NULL,
    "store_id" UUID NOT NULL,
    "sale_id" UUID NOT NULL,
    "inventory_adjustment_id" UUID NOT NULL,
    "reason" TEXT NOT NULL,
    "cancelled_by_user_id" UUID NOT NULL,
    "cancelled_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "sale_cancellations_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "sale_cancellations_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "sale_cancellations_store_id_sale_id_fkey" FOREIGN KEY ("store_id", "sale_id") REFERENCES "sales"("store_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "sale_cancellations_store_id_inventory_adjustment_id_fkey" FOREIGN KEY ("store_id", "inventory_adjustment_id") REFERENCES "inventory_adjustments"("store_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "sale_cancellations_store_id_cancelled_by_user_id_fkey" FOREIGN KEY ("store_id", "cancelled_by_user_id") REFERENCES "users"("store_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "sale_cancellations_store_id_id_key" ON "sale_cancellations"("store_id", "id");
CREATE UNIQUE INDEX "sale_cancellations_store_id_sale_id_key" ON "sale_cancellations"("store_id", "sale_id");
CREATE UNIQUE INDEX "sale_cancellations_store_id_inventory_adjustment_id_key" ON "sale_cancellations"("store_id", "inventory_adjustment_id");
CREATE INDEX "sale_cancellations_store_id_cancelled_at_idx" ON "sale_cancellations"("store_id", "cancelled_at");
ALTER TABLE "goods_receipts" ALTER COLUMN "purchase_order_id" DROP NOT NULL;
ALTER TABLE "goods_receipt_items" ALTER COLUMN "purchase_order_item_id" DROP NOT NULL;
INSERT INTO "permissions" ("id", "code", "module", "action", "description")
VALUES
  (gen_random_uuid(), 'pos.cancel', 'pos', 'cancel', 'Cancel POS sales with stock reversal'),
  (gen_random_uuid(), 'purchasing.cancel', 'purchasing', 'cancel', 'Delete purchase orders with stock reversal')
ON CONFLICT ("code") DO NOTHING;
INSERT INTO "role_permissions" ("role_id", "permission_id")
SELECT r."id", p."id"
FROM "roles" r
JOIN "permissions" p ON p."code" IN ('pos.cancel', 'purchasing.cancel')
WHERE r."code" = 'SUPER_ADMIN'
ON CONFLICT ("role_id", "permission_id") DO NOTHING;
DELETE FROM "role_permissions" AS rp
USING "roles" AS r, "permissions" AS p
WHERE rp."role_id" = r."id"
  AND rp."permission_id" = p."id"
  AND p."code" IN ('pos.cancel', 'purchasing.cancel')
  AND r."code" <> 'SUPER_ADMIN';
