DELETE FROM "role_permissions"
WHERE "role_id" IN (
    SELECT "id" FROM "roles"
    WHERE "code" IN ('SUPER_ADMIN', 'ADMIN', 'CASHIER', 'BARISTA', 'MANAGER')
);

WITH role_permission_codes("role_code", "permission_code") AS (
    SELECT 'SUPER_ADMIN', "code" FROM "permissions"
    UNION ALL
    SELECT 'ADMIN', code FROM (VALUES
        ('dashboard.view'), ('pos.view'), ('pos.search'), ('orders.view'), ('orders.search'),
        ('products.view'), ('products.create'), ('products.update'), ('products.delete'),
        ('inventory.view'), ('inventory.adjust'), ('transfers.view'), ('transfers.create'),
        ('transfers.dispatch'), ('transfers.receive'), ('transfers.cancel'),
        ('catalog.view'), ('catalog.create'), ('catalog.update'), ('catalog.delete'),
        ('purchasing.view'), ('purchasing.create'), ('purchasing.update'), ('purchasing.approve'),
        ('purchasing.receive'), ('reports.view')
    ) AS permissions(code)
    UNION ALL
    SELECT 'CASHIER', code FROM (VALUES
        ('dashboard.view'), ('pos.view'), ('pos.search'), ('pos.checkout'), ('orders.view'),
        ('products.view'), ('inventory.view'), ('transfers.view'), ('catalog.view')
    ) AS permissions(code)
    UNION ALL
    SELECT 'BARISTA', code FROM (VALUES
        ('orders.view'), ('orders.search'), ('orders.update_fulfillment')
    ) AS permissions(code)
    UNION ALL
    SELECT 'MANAGER', code FROM (VALUES
        ('dashboard.view'), ('pos.view'), ('orders.view'), ('products.view'),
        ('inventory.view'), ('transfers.view'), ('purchasing.view'), ('reports.view')
    ) AS permissions(code)
)
INSERT INTO "role_permissions" ("role_id", "permission_id")
SELECT r."id", p."id"
FROM role_permission_codes rp
JOIN "roles" r ON r."code" = rp."role_code"
JOIN "permissions" p ON p."code" = rp."permission_code"
ON CONFLICT ("role_id", "permission_id") DO NOTHING;
