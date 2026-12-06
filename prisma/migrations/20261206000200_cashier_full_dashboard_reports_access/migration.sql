INSERT INTO "role_permissions" ("role_id", "permission_id")
SELECT r."id", p."id"
FROM "roles" r
JOIN "permissions" p ON p."code" IN ('dashboard.view', 'reports.view')
WHERE r."code" = 'CASHIER'
ON CONFLICT ("role_id", "permission_id") DO NOTHING;
