DROP INDEX IF EXISTS "products_store_sku_lower_key";
CREATE UNIQUE INDEX "products_store_sku_lower_key"
ON "products" ("store_id", lower("sku"))
WHERE "is_active" = true;

INSERT INTO "permissions" ("id", "code", "module", "action", "description")
VALUES (gen_random_uuid(), 'purchasing.cancel', 'purchasing', 'cancel', 'Cancel purchase orders')
ON CONFLICT ("code") DO NOTHING;

DELETE FROM "role_permissions" AS rp
USING "roles" AS r, "permissions" AS p
WHERE rp."role_id" = r."id"
  AND rp."permission_id" = p."id"
  AND p."code" = 'pos.cancel'
  AND r."code" <> 'SUPER_ADMIN';

DELETE FROM "role_permissions" AS rp
USING "roles" AS r, "permissions" AS p
WHERE rp."role_id" = r."id"
  AND rp."permission_id" = p."id"
  AND p."code" = 'purchasing.cancel'
  AND r."code" <> 'SUPER_ADMIN';
