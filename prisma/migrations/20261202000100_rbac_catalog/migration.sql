INSERT INTO "roles" ("id", "code", "name", "is_system")
VALUES
    (gen_random_uuid(), 'SUPER_ADMIN', 'Super Admin', true),
    (gen_random_uuid(), 'ADMIN', 'Admin', true),
    (gen_random_uuid(), 'CASHIER', 'Kasir', true),
    (gen_random_uuid(), 'BARISTA', 'Barista', true),
    (gen_random_uuid(), 'MANAGER', 'Manajer', true)
ON CONFLICT ("code") DO UPDATE SET
    "name" = EXCLUDED."name",
    "is_system" = true;

INSERT INTO "permissions" ("id", "code", "module", "action", "description")
VALUES
    (gen_random_uuid(), 'dashboard.view', 'dashboard', 'view', 'View the store dashboard'),
    (gen_random_uuid(), 'pos.view', 'pos', 'view', 'View the point-of-sale screen'),
    (gen_random_uuid(), 'pos.search', 'pos', 'search', 'Search products at the point of sale'),
    (gen_random_uuid(), 'pos.checkout', 'pos', 'checkout', 'Complete point-of-sale transactions'),
    (gen_random_uuid(), 'orders.view', 'orders', 'view', 'View order queue'),
    (gen_random_uuid(), 'orders.search', 'orders', 'search', 'Search orders'),
    (gen_random_uuid(), 'orders.update_fulfillment', 'orders', 'update_fulfillment', 'Complete order fulfillment'),
    (gen_random_uuid(), 'products.view', 'products', 'view', 'View products'),
    (gen_random_uuid(), 'products.create', 'products', 'create', 'Create products'),
    (gen_random_uuid(), 'products.update', 'products', 'update', 'Update products'),
    (gen_random_uuid(), 'products.delete', 'products', 'delete', 'Archive products'),
    (gen_random_uuid(), 'inventory.view', 'inventory', 'view', 'View inventory'),
    (gen_random_uuid(), 'inventory.adjust', 'inventory', 'adjust', 'Adjust inventory counts'),
    (gen_random_uuid(), 'transfers.view', 'transfers', 'view', 'View warehouse transfers'),
    (gen_random_uuid(), 'transfers.create', 'transfers', 'create', 'Create warehouse transfers'),
    (gen_random_uuid(), 'transfers.dispatch', 'transfers', 'dispatch', 'Dispatch warehouse transfers'),
    (gen_random_uuid(), 'transfers.receive', 'transfers', 'receive', 'Receive warehouse transfers'),
    (gen_random_uuid(), 'transfers.cancel', 'transfers', 'cancel', 'Cancel draft warehouse transfers'),
    (gen_random_uuid(), 'catalog.view', 'catalog', 'view', 'View categories and master data'),
    (gen_random_uuid(), 'catalog.create', 'catalog', 'create', 'Create categories and master data'),
    (gen_random_uuid(), 'catalog.update', 'catalog', 'update', 'Update categories and master data'),
    (gen_random_uuid(), 'catalog.delete', 'catalog', 'delete', 'Archive categories and master data'),
    (gen_random_uuid(), 'purchasing.view', 'purchasing', 'view', 'View purchasing records'),
    (gen_random_uuid(), 'purchasing.create', 'purchasing', 'create', 'Create purchase orders'),
    (gen_random_uuid(), 'purchasing.update', 'purchasing', 'update', 'Update draft purchase orders'),
    (gen_random_uuid(), 'purchasing.approve', 'purchasing', 'approve', 'Approve purchase orders'),
    (gen_random_uuid(), 'purchasing.receive', 'purchasing', 'receive', 'Receive goods against purchase orders'),
    (gen_random_uuid(), 'reports.view', 'reports', 'view', 'View business reports'),
    (gen_random_uuid(), 'users.view', 'users', 'view', 'View user accounts'),
    (gen_random_uuid(), 'users.create', 'users', 'create', 'Create user accounts'),
    (gen_random_uuid(), 'users.update', 'users', 'update', 'Update user profile and role'),
    (gen_random_uuid(), 'users.deactivate', 'users', 'deactivate', 'Deactivate or reactivate user accounts'),
    (gen_random_uuid(), 'customers.view', 'customers', 'view', 'View customers'),
    (gen_random_uuid(), 'customers.create', 'customers', 'create', 'Create customers'),
    (gen_random_uuid(), 'customers.update', 'customers', 'update', 'Update customers'),
    (gen_random_uuid(), 'cash_sessions.view', 'cash_sessions', 'view', 'View cash sessions'),
    (gen_random_uuid(), 'cash_sessions.open', 'cash_sessions', 'open', 'Open a cash session'),
    (gen_random_uuid(), 'cash_sessions.close', 'cash_sessions', 'close', 'Close a cash session'),
    (gen_random_uuid(), 'expenses.view', 'expenses', 'view', 'View expenses'),
    (gen_random_uuid(), 'expenses.create', 'expenses', 'create', 'Create expenses'),
    (gen_random_uuid(), 'expenses.update', 'expenses', 'update', 'Update expenses')
ON CONFLICT ("code") DO UPDATE SET
    "module" = EXCLUDED."module",
    "action" = EXCLUDED."action",
    "description" = EXCLUDED."description";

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
        ('products.view'), ('inventory.view'), ('catalog.view'), ('customers.view'),
        ('customers.create'), ('customers.update'), ('cash_sessions.view'),
        ('cash_sessions.open'), ('cash_sessions.close')
    ) AS permissions(code)
    UNION ALL
    SELECT 'BARISTA', code FROM (VALUES
        ('orders.view'), ('orders.search'), ('orders.update_fulfillment')
    ) AS permissions(code)
    UNION ALL
    SELECT 'MANAGER', code FROM (VALUES
        ('dashboard.view'), ('pos.view'), ('pos.search'), ('orders.view'),
        ('products.view'), ('inventory.view'), ('purchasing.view'), ('reports.view')
    ) AS permissions(code)
)
INSERT INTO "role_permissions" ("role_id", "permission_id")
SELECT r."id", p."id"
FROM role_permission_codes rp
JOIN "roles" r ON r."code" = rp."role_code"
JOIN "permissions" p ON p."code" = rp."permission_code"
ON CONFLICT ("role_id", "permission_id") DO NOTHING;
