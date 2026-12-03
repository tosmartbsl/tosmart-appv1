-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "order_type" AS ENUM ('POS', 'TOSCO');

-- CreateEnum
CREATE TYPE "fulfillment_status" AS ENUM ('WAITING', 'COMPLETED');

-- CreateEnum
CREATE TYPE "cash_session_status" AS ENUM ('OPEN', 'CLOSED');

-- CreateEnum
CREATE TYPE "transfer_status" AS ENUM ('DRAFT', 'DISPATCHED', 'RECEIVED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "transfer_ledger_stage" AS ENUM ('DISPATCH_OUT', 'RECEIVE_IN');

-- CreateEnum
CREATE TYPE "stock_movement_type" AS ENUM ('SALE_OUT', 'RETURN_IN', 'RECEIPT_IN', 'ADJUSTMENT', 'TRANSFER_DISPATCH', 'TRANSFER_RECEIPT', 'REVERSAL');

-- CreateEnum
CREATE TYPE "cost_source" AS ENUM ('RECEIPT_INVOICE', 'MANUAL_CONFIRMED', 'OTHER_APPROVED');

-- CreateEnum
CREATE TYPE "payment_refund_status" AS ENUM ('PENDING', 'SUCCEEDED', 'FAILED', 'CANCELLED');

-- CreateTable
CREATE TABLE "stores" (
    "id" UUID NOT NULL,
    "code" VARCHAR(40) NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "timezone" VARCHAR(80) NOT NULL DEFAULT 'Asia/Jakarta',
    "currency" CHAR(3) NOT NULL DEFAULT 'IDR',
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "stores_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "employees" (
    "id" UUID NOT NULL,
    "store_id" UUID NOT NULL,
    "staff_code" VARCHAR(60) NOT NULL,
    "name" VARCHAR(180) NOT NULL,
    "email" VARCHAR(254),
    "phone" VARCHAR(40),
    "role_label" VARCHAR(100),
    "shift_label" VARCHAR(100),
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "employees_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL,
    "store_id" UUID NOT NULL,
    "employee_id" UUID,
    "email" VARCHAR(254) NOT NULL,
    "name" VARCHAR(180) NOT NULL,
    "password_hash" VARCHAR(255) NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_by_user_id" UUID,
    "last_login_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "auth_sessions" (
    "id" UUID NOT NULL,
    "store_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "token_hash" VARCHAR(255) NOT NULL,
    "device_label" VARCHAR(160),
    "ip_address" INET,
    "user_agent" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_seen_at" TIMESTAMPTZ(6),
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "revoked_at" TIMESTAMPTZ(6),

    CONSTRAINT "auth_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "roles" (
    "id" UUID NOT NULL,
    "code" VARCHAR(60) NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "is_system" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "roles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "permissions" (
    "id" UUID NOT NULL,
    "code" VARCHAR(120) NOT NULL,
    "module" VARCHAR(100) NOT NULL,
    "action" VARCHAR(100) NOT NULL,
    "description" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "permissions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_roles" (
    "id" UUID NOT NULL,
    "store_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "role_id" UUID NOT NULL,
    "assigned_by_user_id" UUID,
    "assigned_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revoked_at" TIMESTAMPTZ(6),

    CONSTRAINT "user_roles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "role_permissions" (
    "role_id" UUID NOT NULL,
    "permission_id" UUID NOT NULL,

    CONSTRAINT "role_permissions_pkey" PRIMARY KEY ("role_id","permission_id")
);

-- CreateTable
CREATE TABLE "categories" (
    "id" UUID NOT NULL,
    "store_id" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "units" (
    "id" UUID NOT NULL,
    "store_id" UUID NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "units_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "products" (
    "id" UUID NOT NULL,
    "store_id" UUID NOT NULL,
    "category_id" UUID NOT NULL,
    "sku" VARCHAR(80) NOT NULL,
    "barcode" VARCHAR(120),
    "name" VARCHAR(200) NOT NULL,
    "base_unit_id" UUID NOT NULL,
    "sale_price" DECIMAL(18,2) NOT NULL,
    "hpp" DECIMAL(18,6) NOT NULL DEFAULT 0,
    "minimum_stock" DECIMAL(18,3) NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_by_user_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "products_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "product_purchase_units" (
    "id" UUID NOT NULL,
    "store_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "unit_id" UUID NOT NULL,
    "factor_to_base" DECIMAL(18,6) NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "product_purchase_units_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "warehouses" (
    "id" UUID NOT NULL,
    "store_id" UUID NOT NULL,
    "code" VARCHAR(60) NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "is_transit" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "warehouses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stock_balances" (
    "store_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "warehouse_id" UUID NOT NULL,
    "quantity" DECIMAL(18,3) NOT NULL DEFAULT 0,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "stock_balances_pkey" PRIMARY KEY ("store_id","product_id","warehouse_id")
);

-- CreateTable
CREATE TABLE "stock_ledger" (
    "id" UUID NOT NULL,
    "store_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "warehouse_id" UUID NOT NULL,
    "counter_warehouse_id" UUID,
    "quantity_delta" DECIMAL(18,3) NOT NULL,
    "movement_type" "stock_movement_type" NOT NULL,
    "unit_cost_snapshot" DECIMAL(18,6),
    "reason" TEXT,
    "created_by_user_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "stock_ledger_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inventory_adjustments" (
    "id" UUID NOT NULL,
    "store_id" UUID NOT NULL,
    "adjustment_no" VARCHAR(80) NOT NULL,
    "warehouse_id" UUID NOT NULL,
    "status" VARCHAR(32) NOT NULL,
    "reason" VARCHAR(120) NOT NULL,
    "note" TEXT,
    "created_by_user_id" UUID NOT NULL,
    "posted_at" TIMESTAMPTZ(6),
    "idempotency_key" VARCHAR(160),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "inventory_adjustments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inventory_adjustment_items" (
    "id" UUID NOT NULL,
    "store_id" UUID NOT NULL,
    "adjustment_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "system_quantity" DECIMAL(18,3) NOT NULL,
    "counted_quantity" DECIMAL(18,3) NOT NULL,
    "quantity_delta" DECIMAL(18,3) NOT NULL,
    "hpp_snapshot" DECIMAL(18,6) NOT NULL,
    "note" TEXT,

    CONSTRAINT "inventory_adjustment_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "warehouse_transfers" (
    "id" UUID NOT NULL,
    "store_id" UUID NOT NULL,
    "transfer_no" VARCHAR(80) NOT NULL,
    "source_warehouse_id" UUID NOT NULL,
    "destination_warehouse_id" UUID NOT NULL,
    "transit_warehouse_id" UUID NOT NULL,
    "status" "transfer_status" NOT NULL DEFAULT 'DRAFT',
    "created_by_user_id" UUID NOT NULL,
    "dispatched_by_user_id" UUID,
    "received_by_user_id" UUID,
    "dispatched_at" TIMESTAMPTZ(6),
    "received_at" TIMESTAMPTZ(6),
    "note" TEXT,
    "idempotency_key" VARCHAR(160),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "warehouse_transfers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "warehouse_transfer_items" (
    "id" UUID NOT NULL,
    "store_id" UUID NOT NULL,
    "transfer_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "quantity" DECIMAL(18,3) NOT NULL,
    "hpp_snapshot" DECIMAL(18,6) NOT NULL,

    CONSTRAINT "warehouse_transfer_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "customers" (
    "id" UUID NOT NULL,
    "store_id" UUID NOT NULL,
    "customer_no" VARCHAR(80),
    "name" VARCHAR(180) NOT NULL,
    "email" VARCHAR(254),
    "phone" VARCHAR(40),
    "group_name" VARCHAR(100),
    "loyalty_points" INTEGER NOT NULL DEFAULT 0,
    "credit_balance" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "customers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sales" (
    "id" UUID NOT NULL,
    "store_id" UUID NOT NULL,
    "invoice_no" VARCHAR(100) NOT NULL,
    "order_type" "order_type" NOT NULL,
    "customer_id" UUID,
    "cashier_user_id" UUID NOT NULL,
    "cash_session_id" UUID,
    "warehouse_id" UUID NOT NULL,
    "sale_status" VARCHAR(32) NOT NULL,
    "fulfillment_status" "fulfillment_status",
    "subtotal" DECIMAL(18,2) NOT NULL,
    "discount_total" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "tax_total" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "total" DECIMAL(18,2) NOT NULL,
    "sold_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "idempotency_key" VARCHAR(160),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sales_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sale_items" (
    "id" UUID NOT NULL,
    "store_id" UUID NOT NULL,
    "sale_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "sku_snapshot" VARCHAR(80) NOT NULL,
    "name_snapshot" VARCHAR(200) NOT NULL,
    "category_snapshot" VARCHAR(120),
    "quantity" DECIMAL(18,3) NOT NULL,
    "unit_name_snapshot" VARCHAR(80) NOT NULL,
    "unit_price" DECIMAL(18,2) NOT NULL,
    "hpp_snapshot" DECIMAL(18,6) NOT NULL,
    "line_total" DECIMAL(18,2) NOT NULL,
    "returned_quantity" DECIMAL(18,3) NOT NULL DEFAULT 0,

    CONSTRAINT "sale_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payments" (
    "id" UUID NOT NULL,
    "store_id" UUID NOT NULL,
    "sale_id" UUID NOT NULL,
    "method" VARCHAR(40) NOT NULL,
    "amount" DECIMAL(18,2) NOT NULL,
    "cash_received" DECIMAL(18,2),
    "change_amount" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "provider_reference" VARCHAR(180),
    "payment_status" VARCHAR(32) NOT NULL,
    "paid_at" TIMESTAMPTZ(6),
    "idempotency_key" VARCHAR(160),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "returns" (
    "id" UUID NOT NULL,
    "store_id" UUID NOT NULL,
    "return_no" VARCHAR(100) NOT NULL,
    "sale_id" UUID NOT NULL,
    "processed_by_user_id" UUID NOT NULL,
    "warehouse_id" UUID NOT NULL,
    "status" VARCHAR(32) NOT NULL,
    "reason" TEXT,
    "returned_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "idempotency_key" VARCHAR(160),

    CONSTRAINT "returns_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "return_items" (
    "id" UUID NOT NULL,
    "store_id" UUID NOT NULL,
    "sale_id" UUID NOT NULL,
    "return_id" UUID NOT NULL,
    "sale_item_id" UUID NOT NULL,
    "quantity" DECIMAL(18,3) NOT NULL,
    "unit_price_snapshot" DECIMAL(18,2) NOT NULL,
    "restock" BOOLEAN NOT NULL DEFAULT true,
    "condition_note" TEXT,

    CONSTRAINT "return_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payment_refunds" (
    "id" UUID NOT NULL,
    "store_id" UUID NOT NULL,
    "sale_id" UUID NOT NULL,
    "payment_id" UUID NOT NULL,
    "return_id" UUID,
    "refund_no" VARCHAR(100) NOT NULL,
    "amount" DECIMAL(18,2) NOT NULL,
    "method" VARCHAR(40) NOT NULL,
    "provider_reference" VARCHAR(180),
    "refund_status" "payment_refund_status" NOT NULL,
    "reason" TEXT,
    "processed_by_user_id" UUID NOT NULL,
    "refunded_at" TIMESTAMPTZ(6),
    "idempotency_key" VARCHAR(160),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payment_refunds_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cash_registers" (
    "id" UUID NOT NULL,
    "store_id" UUID NOT NULL,
    "register_code" VARCHAR(60) NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "device_label" VARCHAR(160),
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "cash_registers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cash_sessions" (
    "id" UUID NOT NULL,
    "store_id" UUID NOT NULL,
    "cash_register_id" UUID,
    "user_id" UUID NOT NULL,
    "warehouse_id" UUID NOT NULL,
    "status" "cash_session_status" NOT NULL DEFAULT 'OPEN',
    "opening_cash" DECIMAL(18,2) NOT NULL,
    "closing_cash_counted" DECIMAL(18,2),
    "expected_cash" DECIMAL(18,2),
    "variance" DECIMAL(18,2),
    "opened_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "closed_at" TIMESTAMPTZ(6),
    "note" TEXT,

    CONSTRAINT "cash_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "suppliers" (
    "id" UUID NOT NULL,
    "store_id" UUID NOT NULL,
    "name" VARCHAR(180) NOT NULL,
    "contact_name" VARCHAR(160),
    "email" VARCHAR(254),
    "phone" VARCHAR(40),
    "address" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "notes" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "suppliers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_orders" (
    "id" UUID NOT NULL,
    "store_id" UUID NOT NULL,
    "po_no" VARCHAR(100) NOT NULL,
    "supplier_id" UUID NOT NULL,
    "status" VARCHAR(32) NOT NULL,
    "ordered_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "approved_by_user_id" UUID,
    "approved_at" TIMESTAMPTZ(6),
    "note" TEXT,
    "total" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "created_by_user_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "purchase_orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_order_items" (
    "id" UUID NOT NULL,
    "store_id" UUID NOT NULL,
    "purchase_order_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "quantity_ordered" DECIMAL(18,3) NOT NULL,
    "quantity_received" DECIMAL(18,3) NOT NULL DEFAULT 0,
    "purchase_unit_name_snapshot" VARCHAR(80) NOT NULL,
    "base_unit_name_snapshot" VARCHAR(80) NOT NULL,
    "conversion_factor" DECIMAL(18,6) NOT NULL,
    "unit_price_purchase" DECIMAL(18,2) NOT NULL,
    "suggested_sale_price" DECIMAL(18,2),
    "sale_price_unit" VARCHAR(80),
    "line_total" DECIMAL(18,2) NOT NULL,

    CONSTRAINT "purchase_order_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "goods_receipts" (
    "id" UUID NOT NULL,
    "store_id" UUID NOT NULL,
    "receipt_no" VARCHAR(100) NOT NULL,
    "purchase_order_id" UUID NOT NULL,
    "warehouse_id" UUID NOT NULL,
    "status" VARCHAR(32) NOT NULL,
    "received_by_user_id" UUID NOT NULL,
    "received_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "idempotency_key" VARCHAR(160),

    CONSTRAINT "goods_receipts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "goods_receipt_items" (
    "id" UUID NOT NULL,
    "store_id" UUID NOT NULL,
    "goods_receipt_id" UUID NOT NULL,
    "purchase_order_item_id" UUID NOT NULL,
    "quantity_purchase_unit" DECIMAL(18,3) NOT NULL,
    "conversion_factor_snapshot" DECIMAL(18,6) NOT NULL,
    "quantity_base_unit" DECIMAL(18,3) NOT NULL,
    "unit_cost_purchase_actual" DECIMAL(18,2) NOT NULL,
    "unit_cost_base_actual" DECIMAL(18,6) NOT NULL,
    "cost_source" "cost_source" NOT NULL,
    "cost_note" TEXT,

    CONSTRAINT "goods_receipt_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "expenses" (
    "id" UUID NOT NULL,
    "store_id" UUID NOT NULL,
    "expense_no" VARCHAR(100) NOT NULL,
    "title" VARCHAR(180) NOT NULL,
    "category" VARCHAR(100) NOT NULL,
    "amount" DECIMAL(18,2) NOT NULL,
    "method" VARCHAR(40) NOT NULL,
    "cash_session_id" UUID,
    "recorded_by_user_id" UUID NOT NULL,
    "occurred_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "note" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "expenses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_logs" (
    "id" UUID NOT NULL,
    "store_id" UUID NOT NULL,
    "actor_user_id" UUID,
    "action" VARCHAR(120) NOT NULL,
    "entity_type" VARCHAR(120) NOT NULL,
    "entity_id" VARCHAR(120) NOT NULL,
    "before_data" JSONB,
    "after_data" JSONB,
    "request_id" VARCHAR(160),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ledger_sale_sources" (
    "ledger_id" UUID NOT NULL,
    "store_id" UUID NOT NULL,
    "sale_item_id" UUID NOT NULL,
    "product_id" UUID NOT NULL
);

-- CreateTable
CREATE TABLE "ledger_return_sources" (
    "ledger_id" UUID NOT NULL,
    "store_id" UUID NOT NULL,
    "return_item_id" UUID NOT NULL,
    "product_id" UUID NOT NULL
);

-- CreateTable
CREATE TABLE "ledger_receipt_sources" (
    "ledger_id" UUID NOT NULL,
    "store_id" UUID NOT NULL,
    "goods_receipt_item_id" UUID NOT NULL,
    "product_id" UUID NOT NULL
);

-- CreateTable
CREATE TABLE "ledger_adjustment_sources" (
    "ledger_id" UUID NOT NULL,
    "store_id" UUID NOT NULL,
    "inventory_adjustment_item_id" UUID NOT NULL,
    "product_id" UUID NOT NULL
);

-- CreateTable
CREATE TABLE "ledger_transfer_sources" (
    "ledger_id" UUID NOT NULL,
    "store_id" UUID NOT NULL,
    "transfer_item_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "stage" "transfer_ledger_stage" NOT NULL
);

-- CreateIndex
CREATE UNIQUE INDEX "stores_code_key" ON "stores"("code");

-- CreateIndex
CREATE INDEX "employees_store_id_is_active_idx" ON "employees"("store_id", "is_active");

-- CreateIndex
CREATE UNIQUE INDEX "employees_store_id_id_key" ON "employees"("store_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "employees_store_id_staff_code_key" ON "employees"("store_id", "staff_code");

-- CreateIndex
CREATE INDEX "users_store_id_is_active_idx" ON "users"("store_id", "is_active");

-- CreateIndex
CREATE UNIQUE INDEX "users_store_id_id_key" ON "users"("store_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "users_store_id_email_key" ON "users"("store_id", "email");

-- CreateIndex
CREATE UNIQUE INDEX "users_store_id_employee_id_key" ON "users"("store_id", "employee_id");

-- CreateIndex
CREATE UNIQUE INDEX "auth_sessions_token_hash_key" ON "auth_sessions"("token_hash");

-- CreateIndex
CREATE INDEX "auth_sessions_store_id_user_id_expires_at_idx" ON "auth_sessions"("store_id", "user_id", "expires_at");

-- CreateIndex
CREATE UNIQUE INDEX "auth_sessions_store_id_id_key" ON "auth_sessions"("store_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "roles_code_key" ON "roles"("code");

-- CreateIndex
CREATE UNIQUE INDEX "permissions_code_key" ON "permissions"("code");

-- CreateIndex
CREATE INDEX "user_roles_store_id_user_id_revoked_at_idx" ON "user_roles"("store_id", "user_id", "revoked_at");

-- CreateIndex
CREATE UNIQUE INDEX "user_roles_store_id_id_key" ON "user_roles"("store_id", "id");

-- CreateIndex
CREATE INDEX "categories_store_id_is_active_sort_order_idx" ON "categories"("store_id", "is_active", "sort_order");

-- CreateIndex
CREATE UNIQUE INDEX "categories_store_id_id_key" ON "categories"("store_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "categories_store_id_name_key" ON "categories"("store_id", "name");

-- CreateIndex
CREATE UNIQUE INDEX "units_store_id_id_key" ON "units"("store_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "units_store_id_name_key" ON "units"("store_id", "name");

-- CreateIndex
CREATE INDEX "products_store_id_category_id_is_active_idx" ON "products"("store_id", "category_id", "is_active");

-- CreateIndex
CREATE INDEX "products_store_id_name_idx" ON "products"("store_id", "name");

-- CreateIndex
CREATE INDEX "products_store_id_barcode_idx" ON "products"("store_id", "barcode");

-- CreateIndex
CREATE UNIQUE INDEX "products_store_id_id_key" ON "products"("store_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "products_store_id_id_category_id_key" ON "products"("store_id", "id", "category_id");

-- CreateIndex
CREATE UNIQUE INDEX "products_store_id_id_base_unit_id_key" ON "products"("store_id", "id", "base_unit_id");

-- CreateIndex
CREATE INDEX "product_purchase_units_store_id_product_id_is_active_idx" ON "product_purchase_units"("store_id", "product_id", "is_active");

-- CreateIndex
CREATE UNIQUE INDEX "product_purchase_units_store_id_id_key" ON "product_purchase_units"("store_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "product_purchase_units_store_id_product_id_unit_id_key" ON "product_purchase_units"("store_id", "product_id", "unit_id");

-- CreateIndex
CREATE INDEX "warehouses_store_id_is_active_idx" ON "warehouses"("store_id", "is_active");

-- CreateIndex
CREATE UNIQUE INDEX "warehouses_store_id_id_key" ON "warehouses"("store_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "warehouses_store_id_code_key" ON "warehouses"("store_id", "code");

-- CreateIndex
CREATE INDEX "stock_balances_store_id_warehouse_id_product_id_idx" ON "stock_balances"("store_id", "warehouse_id", "product_id");

-- CreateIndex
CREATE INDEX "stock_ledger_store_id_product_id_warehouse_id_created_at_idx" ON "stock_ledger"("store_id", "product_id", "warehouse_id", "created_at");

-- CreateIndex
CREATE INDEX "stock_ledger_store_id_movement_type_created_at_idx" ON "stock_ledger"("store_id", "movement_type", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "stock_ledger_store_id_id_key" ON "stock_ledger"("store_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "stock_ledger_store_id_id_product_id_key" ON "stock_ledger"("store_id", "id", "product_id");

-- CreateIndex
CREATE INDEX "inventory_adjustments_store_id_status_created_at_idx" ON "inventory_adjustments"("store_id", "status", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "inventory_adjustments_store_id_id_key" ON "inventory_adjustments"("store_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "inventory_adjustments_store_id_adjustment_no_key" ON "inventory_adjustments"("store_id", "adjustment_no");

-- CreateIndex
CREATE UNIQUE INDEX "inventory_adjustments_store_id_idempotency_key_key" ON "inventory_adjustments"("store_id", "idempotency_key");

-- CreateIndex
CREATE INDEX "inventory_adjustment_items_store_id_product_id_idx" ON "inventory_adjustment_items"("store_id", "product_id");

-- CreateIndex
CREATE UNIQUE INDEX "inventory_adjustment_items_store_id_id_key" ON "inventory_adjustment_items"("store_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "inventory_adjustment_items_store_id_id_product_id_key" ON "inventory_adjustment_items"("store_id", "id", "product_id");

-- CreateIndex
CREATE UNIQUE INDEX "inventory_adjustment_items_store_id_adjustment_id_product_i_key" ON "inventory_adjustment_items"("store_id", "adjustment_id", "product_id");

-- CreateIndex
CREATE INDEX "warehouse_transfers_store_id_status_created_at_idx" ON "warehouse_transfers"("store_id", "status", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "warehouse_transfers_store_id_id_key" ON "warehouse_transfers"("store_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "warehouse_transfers_store_id_transfer_no_key" ON "warehouse_transfers"("store_id", "transfer_no");

-- CreateIndex
CREATE UNIQUE INDEX "warehouse_transfers_store_id_idempotency_key_key" ON "warehouse_transfers"("store_id", "idempotency_key");

-- CreateIndex
CREATE INDEX "warehouse_transfer_items_store_id_product_id_idx" ON "warehouse_transfer_items"("store_id", "product_id");

-- CreateIndex
CREATE UNIQUE INDEX "warehouse_transfer_items_store_id_id_key" ON "warehouse_transfer_items"("store_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "warehouse_transfer_items_store_id_id_product_id_key" ON "warehouse_transfer_items"("store_id", "id", "product_id");

-- CreateIndex
CREATE UNIQUE INDEX "warehouse_transfer_items_store_id_transfer_id_product_id_key" ON "warehouse_transfer_items"("store_id", "transfer_id", "product_id");

-- CreateIndex
CREATE INDEX "customers_store_id_name_idx" ON "customers"("store_id", "name");

-- CreateIndex
CREATE INDEX "customers_store_id_phone_idx" ON "customers"("store_id", "phone");

-- CreateIndex
CREATE UNIQUE INDEX "customers_store_id_id_key" ON "customers"("store_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "customers_store_id_customer_no_key" ON "customers"("store_id", "customer_no");

-- CreateIndex
CREATE INDEX "sales_store_id_sold_at_idx" ON "sales"("store_id", "sold_at");

-- CreateIndex
CREATE INDEX "sales_store_id_cashier_user_id_sold_at_idx" ON "sales"("store_id", "cashier_user_id", "sold_at");

-- CreateIndex
CREATE INDEX "sales_store_id_customer_id_sold_at_idx" ON "sales"("store_id", "customer_id", "sold_at");

-- CreateIndex
CREATE INDEX "sales_store_id_order_type_fulfillment_status_idx" ON "sales"("store_id", "order_type", "fulfillment_status");

-- CreateIndex
CREATE UNIQUE INDEX "sales_store_id_id_key" ON "sales"("store_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "sales_store_id_invoice_no_key" ON "sales"("store_id", "invoice_no");

-- CreateIndex
CREATE UNIQUE INDEX "sales_store_id_idempotency_key_key" ON "sales"("store_id", "idempotency_key");

-- CreateIndex
CREATE INDEX "sale_items_store_id_sale_id_idx" ON "sale_items"("store_id", "sale_id");

-- CreateIndex
CREATE INDEX "sale_items_store_id_product_id_idx" ON "sale_items"("store_id", "product_id");

-- CreateIndex
CREATE UNIQUE INDEX "sale_items_store_id_id_key" ON "sale_items"("store_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "sale_items_store_id_id_sale_id_key" ON "sale_items"("store_id", "id", "sale_id");

-- CreateIndex
CREATE UNIQUE INDEX "sale_items_store_id_id_product_id_key" ON "sale_items"("store_id", "id", "product_id");

-- CreateIndex
CREATE INDEX "payments_store_id_sale_id_payment_status_idx" ON "payments"("store_id", "sale_id", "payment_status");

-- CreateIndex
CREATE UNIQUE INDEX "payments_store_id_id_key" ON "payments"("store_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "payments_store_id_id_sale_id_key" ON "payments"("store_id", "id", "sale_id");

-- CreateIndex
CREATE UNIQUE INDEX "payments_store_id_idempotency_key_key" ON "payments"("store_id", "idempotency_key");

-- CreateIndex
CREATE INDEX "returns_store_id_sale_id_returned_at_idx" ON "returns"("store_id", "sale_id", "returned_at");

-- CreateIndex
CREATE UNIQUE INDEX "returns_store_id_id_key" ON "returns"("store_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "returns_store_id_id_sale_id_key" ON "returns"("store_id", "id", "sale_id");

-- CreateIndex
CREATE UNIQUE INDEX "returns_store_id_return_no_key" ON "returns"("store_id", "return_no");

-- CreateIndex
CREATE UNIQUE INDEX "returns_store_id_idempotency_key_key" ON "returns"("store_id", "idempotency_key");

-- CreateIndex
CREATE INDEX "return_items_store_id_return_id_idx" ON "return_items"("store_id", "return_id");

-- CreateIndex
CREATE INDEX "return_items_store_id_sale_item_id_idx" ON "return_items"("store_id", "sale_item_id");

-- CreateIndex
CREATE UNIQUE INDEX "return_items_store_id_id_key" ON "return_items"("store_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "return_items_store_id_id_sale_id_key" ON "return_items"("store_id", "id", "sale_id");

-- CreateIndex
CREATE UNIQUE INDEX "return_items_store_id_id_sale_item_id_key" ON "return_items"("store_id", "id", "sale_item_id");

-- CreateIndex
CREATE INDEX "payment_refunds_store_id_payment_id_refund_status_idx" ON "payment_refunds"("store_id", "payment_id", "refund_status");

-- CreateIndex
CREATE INDEX "payment_refunds_store_id_return_id_idx" ON "payment_refunds"("store_id", "return_id");

-- CreateIndex
CREATE UNIQUE INDEX "payment_refunds_store_id_id_key" ON "payment_refunds"("store_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "payment_refunds_store_id_refund_no_key" ON "payment_refunds"("store_id", "refund_no");

-- CreateIndex
CREATE UNIQUE INDEX "payment_refunds_store_id_idempotency_key_key" ON "payment_refunds"("store_id", "idempotency_key");

-- CreateIndex
CREATE UNIQUE INDEX "cash_registers_store_id_id_key" ON "cash_registers"("store_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "cash_registers_store_id_register_code_key" ON "cash_registers"("store_id", "register_code");

-- CreateIndex
CREATE INDEX "cash_sessions_store_id_user_id_status_idx" ON "cash_sessions"("store_id", "user_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "cash_sessions_store_id_id_key" ON "cash_sessions"("store_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "cash_sessions_store_id_id_user_id_key" ON "cash_sessions"("store_id", "id", "user_id");

-- CreateIndex
CREATE INDEX "suppliers_store_id_name_idx" ON "suppliers"("store_id", "name");

-- CreateIndex
CREATE INDEX "suppliers_store_id_phone_idx" ON "suppliers"("store_id", "phone");

-- CreateIndex
CREATE UNIQUE INDEX "suppliers_store_id_id_key" ON "suppliers"("store_id", "id");

-- CreateIndex
CREATE INDEX "purchase_orders_store_id_status_ordered_at_idx" ON "purchase_orders"("store_id", "status", "ordered_at");

-- CreateIndex
CREATE INDEX "purchase_orders_store_id_supplier_id_ordered_at_idx" ON "purchase_orders"("store_id", "supplier_id", "ordered_at");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_orders_store_id_id_key" ON "purchase_orders"("store_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_orders_store_id_po_no_key" ON "purchase_orders"("store_id", "po_no");

-- CreateIndex
CREATE INDEX "purchase_order_items_store_id_purchase_order_id_idx" ON "purchase_order_items"("store_id", "purchase_order_id");

-- CreateIndex
CREATE INDEX "purchase_order_items_store_id_product_id_idx" ON "purchase_order_items"("store_id", "product_id");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_order_items_store_id_id_key" ON "purchase_order_items"("store_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_order_items_store_id_id_product_id_key" ON "purchase_order_items"("store_id", "id", "product_id");

-- CreateIndex
CREATE INDEX "goods_receipts_store_id_purchase_order_id_received_at_idx" ON "goods_receipts"("store_id", "purchase_order_id", "received_at");

-- CreateIndex
CREATE INDEX "goods_receipts_store_id_warehouse_id_received_at_idx" ON "goods_receipts"("store_id", "warehouse_id", "received_at");

-- CreateIndex
CREATE UNIQUE INDEX "goods_receipts_store_id_id_key" ON "goods_receipts"("store_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "goods_receipts_store_id_receipt_no_key" ON "goods_receipts"("store_id", "receipt_no");

-- CreateIndex
CREATE UNIQUE INDEX "goods_receipts_store_id_idempotency_key_key" ON "goods_receipts"("store_id", "idempotency_key");

-- CreateIndex
CREATE INDEX "goods_receipt_items_store_id_goods_receipt_id_idx" ON "goods_receipt_items"("store_id", "goods_receipt_id");

-- CreateIndex
CREATE INDEX "goods_receipt_items_store_id_purchase_order_item_id_idx" ON "goods_receipt_items"("store_id", "purchase_order_item_id");

-- CreateIndex
CREATE UNIQUE INDEX "goods_receipt_items_store_id_id_key" ON "goods_receipt_items"("store_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "goods_receipt_items_store_id_id_purchase_order_item_id_key" ON "goods_receipt_items"("store_id", "id", "purchase_order_item_id");

-- CreateIndex
CREATE INDEX "expenses_store_id_occurred_at_idx" ON "expenses"("store_id", "occurred_at");

-- CreateIndex
CREATE INDEX "expenses_store_id_category_occurred_at_idx" ON "expenses"("store_id", "category", "occurred_at");

-- CreateIndex
CREATE UNIQUE INDEX "expenses_store_id_id_key" ON "expenses"("store_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "expenses_store_id_expense_no_key" ON "expenses"("store_id", "expense_no");

-- CreateIndex
CREATE INDEX "audit_logs_store_id_entity_type_entity_id_created_at_idx" ON "audit_logs"("store_id", "entity_type", "entity_id", "created_at");

-- CreateIndex
CREATE INDEX "audit_logs_store_id_actor_user_id_created_at_idx" ON "audit_logs"("store_id", "actor_user_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "audit_logs_store_id_id_key" ON "audit_logs"("store_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "ledger_sale_sources_ledger_id_key" ON "ledger_sale_sources"("ledger_id");

-- CreateIndex
CREATE UNIQUE INDEX "ledger_sale_sources_store_id_ledger_id_product_id_key" ON "ledger_sale_sources"("store_id", "ledger_id", "product_id");

-- CreateIndex
CREATE UNIQUE INDEX "ledger_sale_sources_store_id_sale_item_id_key" ON "ledger_sale_sources"("store_id", "sale_item_id");

-- CreateIndex
CREATE UNIQUE INDEX "ledger_sale_sources_store_id_sale_item_id_product_id_key" ON "ledger_sale_sources"("store_id", "sale_item_id", "product_id");

-- CreateIndex
CREATE UNIQUE INDEX "ledger_return_sources_ledger_id_key" ON "ledger_return_sources"("ledger_id");

-- CreateIndex
CREATE UNIQUE INDEX "ledger_return_sources_store_id_ledger_id_product_id_key" ON "ledger_return_sources"("store_id", "ledger_id", "product_id");

-- CreateIndex
CREATE UNIQUE INDEX "ledger_return_sources_store_id_return_item_id_key" ON "ledger_return_sources"("store_id", "return_item_id");

-- CreateIndex
CREATE UNIQUE INDEX "ledger_receipt_sources_ledger_id_key" ON "ledger_receipt_sources"("ledger_id");

-- CreateIndex
CREATE UNIQUE INDEX "ledger_receipt_sources_store_id_ledger_id_product_id_key" ON "ledger_receipt_sources"("store_id", "ledger_id", "product_id");

-- CreateIndex
CREATE UNIQUE INDEX "ledger_receipt_sources_store_id_goods_receipt_item_id_key" ON "ledger_receipt_sources"("store_id", "goods_receipt_item_id");

-- CreateIndex
CREATE UNIQUE INDEX "ledger_adjustment_sources_ledger_id_key" ON "ledger_adjustment_sources"("ledger_id");

-- CreateIndex
CREATE UNIQUE INDEX "ledger_adjustment_sources_store_id_ledger_id_product_id_key" ON "ledger_adjustment_sources"("store_id", "ledger_id", "product_id");

-- CreateIndex
CREATE UNIQUE INDEX "ledger_adjustment_sources_store_id_inventory_adjustment_ite_key" ON "ledger_adjustment_sources"("store_id", "inventory_adjustment_item_id", "product_id");

-- CreateIndex
CREATE UNIQUE INDEX "ledger_transfer_sources_ledger_id_key" ON "ledger_transfer_sources"("ledger_id");

-- CreateIndex
CREATE INDEX "ledger_transfer_sources_store_id_transfer_item_id_idx" ON "ledger_transfer_sources"("store_id", "transfer_item_id");

-- CreateIndex
CREATE UNIQUE INDEX "ledger_transfer_sources_store_id_ledger_id_product_id_key" ON "ledger_transfer_sources"("store_id", "ledger_id", "product_id");

-- CreateIndex
CREATE UNIQUE INDEX "ledger_transfer_sources_store_id_transfer_item_id_stage_key" ON "ledger_transfer_sources"("store_id", "transfer_item_id", "stage");

-- CreateIndex
CREATE UNIQUE INDEX "ledger_transfer_sources_store_id_transfer_item_id_product_i_key" ON "ledger_transfer_sources"("store_id", "transfer_item_id", "product_id", "stage");

-- AddForeignKey
ALTER TABLE "employees" ADD CONSTRAINT "employees_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "users" ADD CONSTRAINT "users_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "users" ADD CONSTRAINT "users_store_id_employee_id_fkey" FOREIGN KEY ("store_id", "employee_id") REFERENCES "employees"("store_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "users" ADD CONSTRAINT "users_store_id_created_by_user_id_fkey" FOREIGN KEY ("store_id", "created_by_user_id") REFERENCES "users"("store_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "auth_sessions" ADD CONSTRAINT "auth_sessions_store_id_user_id_fkey" FOREIGN KEY ("store_id", "user_id") REFERENCES "users"("store_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_roles" ADD CONSTRAINT "user_roles_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_roles" ADD CONSTRAINT "user_roles_store_id_user_id_fkey" FOREIGN KEY ("store_id", "user_id") REFERENCES "users"("store_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_roles" ADD CONSTRAINT "user_roles_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "roles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_roles" ADD CONSTRAINT "user_roles_store_id_assigned_by_user_id_fkey" FOREIGN KEY ("store_id", "assigned_by_user_id") REFERENCES "users"("store_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "role_permissions" ADD CONSTRAINT "role_permissions_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "roles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "role_permissions" ADD CONSTRAINT "role_permissions_permission_id_fkey" FOREIGN KEY ("permission_id") REFERENCES "permissions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "categories" ADD CONSTRAINT "categories_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "units" ADD CONSTRAINT "units_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "products" ADD CONSTRAINT "products_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "products" ADD CONSTRAINT "products_store_id_category_id_fkey" FOREIGN KEY ("store_id", "category_id") REFERENCES "categories"("store_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "products" ADD CONSTRAINT "products_store_id_base_unit_id_fkey" FOREIGN KEY ("store_id", "base_unit_id") REFERENCES "units"("store_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_purchase_units" ADD CONSTRAINT "product_purchase_units_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_purchase_units" ADD CONSTRAINT "product_purchase_units_store_id_product_id_fkey" FOREIGN KEY ("store_id", "product_id") REFERENCES "products"("store_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_purchase_units" ADD CONSTRAINT "product_purchase_units_store_id_unit_id_fkey" FOREIGN KEY ("store_id", "unit_id") REFERENCES "units"("store_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "warehouses" ADD CONSTRAINT "warehouses_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_balances" ADD CONSTRAINT "stock_balances_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_balances" ADD CONSTRAINT "stock_balances_store_id_product_id_fkey" FOREIGN KEY ("store_id", "product_id") REFERENCES "products"("store_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_balances" ADD CONSTRAINT "stock_balances_store_id_warehouse_id_fkey" FOREIGN KEY ("store_id", "warehouse_id") REFERENCES "warehouses"("store_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_ledger" ADD CONSTRAINT "stock_ledger_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_ledger" ADD CONSTRAINT "stock_ledger_store_id_product_id_fkey" FOREIGN KEY ("store_id", "product_id") REFERENCES "products"("store_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_ledger" ADD CONSTRAINT "stock_ledger_store_id_warehouse_id_fkey" FOREIGN KEY ("store_id", "warehouse_id") REFERENCES "warehouses"("store_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_ledger" ADD CONSTRAINT "stock_ledger_store_id_counter_warehouse_id_fkey" FOREIGN KEY ("store_id", "counter_warehouse_id") REFERENCES "warehouses"("store_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_ledger" ADD CONSTRAINT "stock_ledger_store_id_created_by_user_id_fkey" FOREIGN KEY ("store_id", "created_by_user_id") REFERENCES "users"("store_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_adjustments" ADD CONSTRAINT "inventory_adjustments_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_adjustments" ADD CONSTRAINT "inventory_adjustments_store_id_warehouse_id_fkey" FOREIGN KEY ("store_id", "warehouse_id") REFERENCES "warehouses"("store_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_adjustments" ADD CONSTRAINT "inventory_adjustments_store_id_created_by_user_id_fkey" FOREIGN KEY ("store_id", "created_by_user_id") REFERENCES "users"("store_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_adjustment_items" ADD CONSTRAINT "inventory_adjustment_items_store_id_adjustment_id_fkey" FOREIGN KEY ("store_id", "adjustment_id") REFERENCES "inventory_adjustments"("store_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_adjustment_items" ADD CONSTRAINT "inventory_adjustment_items_store_id_product_id_fkey" FOREIGN KEY ("store_id", "product_id") REFERENCES "products"("store_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "warehouse_transfers" ADD CONSTRAINT "warehouse_transfers_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "warehouse_transfers" ADD CONSTRAINT "warehouse_transfers_store_id_source_warehouse_id_fkey" FOREIGN KEY ("store_id", "source_warehouse_id") REFERENCES "warehouses"("store_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "warehouse_transfers" ADD CONSTRAINT "warehouse_transfers_store_id_destination_warehouse_id_fkey" FOREIGN KEY ("store_id", "destination_warehouse_id") REFERENCES "warehouses"("store_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "warehouse_transfers" ADD CONSTRAINT "warehouse_transfers_store_id_transit_warehouse_id_fkey" FOREIGN KEY ("store_id", "transit_warehouse_id") REFERENCES "warehouses"("store_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "warehouse_transfers" ADD CONSTRAINT "warehouse_transfers_store_id_created_by_user_id_fkey" FOREIGN KEY ("store_id", "created_by_user_id") REFERENCES "users"("store_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "warehouse_transfers" ADD CONSTRAINT "warehouse_transfers_store_id_dispatched_by_user_id_fkey" FOREIGN KEY ("store_id", "dispatched_by_user_id") REFERENCES "users"("store_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "warehouse_transfers" ADD CONSTRAINT "warehouse_transfers_store_id_received_by_user_id_fkey" FOREIGN KEY ("store_id", "received_by_user_id") REFERENCES "users"("store_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "warehouse_transfer_items" ADD CONSTRAINT "warehouse_transfer_items_store_id_transfer_id_fkey" FOREIGN KEY ("store_id", "transfer_id") REFERENCES "warehouse_transfers"("store_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "warehouse_transfer_items" ADD CONSTRAINT "warehouse_transfer_items_store_id_product_id_fkey" FOREIGN KEY ("store_id", "product_id") REFERENCES "products"("store_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customers" ADD CONSTRAINT "customers_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales" ADD CONSTRAINT "sales_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales" ADD CONSTRAINT "sales_store_id_customer_id_fkey" FOREIGN KEY ("store_id", "customer_id") REFERENCES "customers"("store_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales" ADD CONSTRAINT "sales_store_id_cashier_user_id_fkey" FOREIGN KEY ("store_id", "cashier_user_id") REFERENCES "users"("store_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales" ADD CONSTRAINT "sales_store_id_cash_session_id_cashier_user_id_fkey" FOREIGN KEY ("store_id", "cash_session_id", "cashier_user_id") REFERENCES "cash_sessions"("store_id", "id", "user_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales" ADD CONSTRAINT "sales_store_id_warehouse_id_fkey" FOREIGN KEY ("store_id", "warehouse_id") REFERENCES "warehouses"("store_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sale_items" ADD CONSTRAINT "sale_items_store_id_sale_id_fkey" FOREIGN KEY ("store_id", "sale_id") REFERENCES "sales"("store_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sale_items" ADD CONSTRAINT "sale_items_store_id_product_id_fkey" FOREIGN KEY ("store_id", "product_id") REFERENCES "products"("store_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_store_id_sale_id_fkey" FOREIGN KEY ("store_id", "sale_id") REFERENCES "sales"("store_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "returns" ADD CONSTRAINT "returns_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "returns" ADD CONSTRAINT "returns_store_id_sale_id_fkey" FOREIGN KEY ("store_id", "sale_id") REFERENCES "sales"("store_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "returns" ADD CONSTRAINT "returns_store_id_processed_by_user_id_fkey" FOREIGN KEY ("store_id", "processed_by_user_id") REFERENCES "users"("store_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "returns" ADD CONSTRAINT "returns_store_id_warehouse_id_fkey" FOREIGN KEY ("store_id", "warehouse_id") REFERENCES "warehouses"("store_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "return_items" ADD CONSTRAINT "return_items_store_id_sale_item_id_sale_id_fkey" FOREIGN KEY ("store_id", "sale_item_id", "sale_id") REFERENCES "sale_items"("store_id", "id", "sale_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "return_items" ADD CONSTRAINT "return_items_store_id_return_id_sale_id_fkey" FOREIGN KEY ("store_id", "return_id", "sale_id") REFERENCES "returns"("store_id", "id", "sale_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_refunds" ADD CONSTRAINT "payment_refunds_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_refunds" ADD CONSTRAINT "payment_refunds_store_id_sale_id_fkey" FOREIGN KEY ("store_id", "sale_id") REFERENCES "sales"("store_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_refunds" ADD CONSTRAINT "payment_refunds_store_id_payment_id_sale_id_fkey" FOREIGN KEY ("store_id", "payment_id", "sale_id") REFERENCES "payments"("store_id", "id", "sale_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_refunds" ADD CONSTRAINT "payment_refunds_store_id_return_id_sale_id_fkey" FOREIGN KEY ("store_id", "return_id", "sale_id") REFERENCES "returns"("store_id", "id", "sale_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_refunds" ADD CONSTRAINT "payment_refunds_store_id_processed_by_user_id_fkey" FOREIGN KEY ("store_id", "processed_by_user_id") REFERENCES "users"("store_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cash_registers" ADD CONSTRAINT "cash_registers_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cash_sessions" ADD CONSTRAINT "cash_sessions_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cash_sessions" ADD CONSTRAINT "cash_sessions_store_id_cash_register_id_fkey" FOREIGN KEY ("store_id", "cash_register_id") REFERENCES "cash_registers"("store_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cash_sessions" ADD CONSTRAINT "cash_sessions_store_id_user_id_fkey" FOREIGN KEY ("store_id", "user_id") REFERENCES "users"("store_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cash_sessions" ADD CONSTRAINT "cash_sessions_store_id_warehouse_id_fkey" FOREIGN KEY ("store_id", "warehouse_id") REFERENCES "warehouses"("store_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "suppliers" ADD CONSTRAINT "suppliers_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_store_id_supplier_id_fkey" FOREIGN KEY ("store_id", "supplier_id") REFERENCES "suppliers"("store_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_store_id_created_by_user_id_fkey" FOREIGN KEY ("store_id", "created_by_user_id") REFERENCES "users"("store_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_store_id_approved_by_user_id_fkey" FOREIGN KEY ("store_id", "approved_by_user_id") REFERENCES "users"("store_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_order_items" ADD CONSTRAINT "purchase_order_items_store_id_purchase_order_id_fkey" FOREIGN KEY ("store_id", "purchase_order_id") REFERENCES "purchase_orders"("store_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_order_items" ADD CONSTRAINT "purchase_order_items_store_id_product_id_fkey" FOREIGN KEY ("store_id", "product_id") REFERENCES "products"("store_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "goods_receipts" ADD CONSTRAINT "goods_receipts_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "goods_receipts" ADD CONSTRAINT "goods_receipts_store_id_purchase_order_id_fkey" FOREIGN KEY ("store_id", "purchase_order_id") REFERENCES "purchase_orders"("store_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "goods_receipts" ADD CONSTRAINT "goods_receipts_store_id_warehouse_id_fkey" FOREIGN KEY ("store_id", "warehouse_id") REFERENCES "warehouses"("store_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "goods_receipts" ADD CONSTRAINT "goods_receipts_store_id_received_by_user_id_fkey" FOREIGN KEY ("store_id", "received_by_user_id") REFERENCES "users"("store_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "goods_receipt_items" ADD CONSTRAINT "goods_receipt_items_store_id_goods_receipt_id_fkey" FOREIGN KEY ("store_id", "goods_receipt_id") REFERENCES "goods_receipts"("store_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "goods_receipt_items" ADD CONSTRAINT "goods_receipt_items_store_id_purchase_order_item_id_fkey" FOREIGN KEY ("store_id", "purchase_order_item_id") REFERENCES "purchase_order_items"("store_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_store_id_cash_session_id_fkey" FOREIGN KEY ("store_id", "cash_session_id") REFERENCES "cash_sessions"("store_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_store_id_recorded_by_user_id_fkey" FOREIGN KEY ("store_id", "recorded_by_user_id") REFERENCES "users"("store_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_store_id_actor_user_id_fkey" FOREIGN KEY ("store_id", "actor_user_id") REFERENCES "users"("store_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ledger_sale_sources" ADD CONSTRAINT "ledger_sale_sources_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ledger_sale_sources" ADD CONSTRAINT "ledger_sale_sources_store_id_ledger_id_product_id_fkey" FOREIGN KEY ("store_id", "ledger_id", "product_id") REFERENCES "stock_ledger"("store_id", "id", "product_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ledger_sale_sources" ADD CONSTRAINT "ledger_sale_sources_store_id_sale_item_id_product_id_fkey" FOREIGN KEY ("store_id", "sale_item_id", "product_id") REFERENCES "sale_items"("store_id", "id", "product_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ledger_return_sources" ADD CONSTRAINT "ledger_return_sources_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ledger_return_sources" ADD CONSTRAINT "ledger_return_sources_store_id_ledger_id_product_id_fkey" FOREIGN KEY ("store_id", "ledger_id", "product_id") REFERENCES "stock_ledger"("store_id", "id", "product_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ledger_return_sources" ADD CONSTRAINT "ledger_return_sources_store_id_return_item_id_fkey" FOREIGN KEY ("store_id", "return_item_id") REFERENCES "return_items"("store_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ledger_receipt_sources" ADD CONSTRAINT "ledger_receipt_sources_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ledger_receipt_sources" ADD CONSTRAINT "ledger_receipt_sources_store_id_ledger_id_product_id_fkey" FOREIGN KEY ("store_id", "ledger_id", "product_id") REFERENCES "stock_ledger"("store_id", "id", "product_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ledger_receipt_sources" ADD CONSTRAINT "ledger_receipt_sources_store_id_goods_receipt_item_id_fkey" FOREIGN KEY ("store_id", "goods_receipt_item_id") REFERENCES "goods_receipt_items"("store_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ledger_adjustment_sources" ADD CONSTRAINT "ledger_adjustment_sources_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ledger_adjustment_sources" ADD CONSTRAINT "ledger_adjustment_sources_store_id_ledger_id_product_id_fkey" FOREIGN KEY ("store_id", "ledger_id", "product_id") REFERENCES "stock_ledger"("store_id", "id", "product_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ledger_adjustment_sources" ADD CONSTRAINT "ledger_adjustment_sources_store_id_inventory_adjustment_it_fkey" FOREIGN KEY ("store_id", "inventory_adjustment_item_id", "product_id") REFERENCES "inventory_adjustment_items"("store_id", "id", "product_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ledger_transfer_sources" ADD CONSTRAINT "ledger_transfer_sources_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ledger_transfer_sources" ADD CONSTRAINT "ledger_transfer_sources_store_id_ledger_id_product_id_fkey" FOREIGN KEY ("store_id", "ledger_id", "product_id") REFERENCES "stock_ledger"("store_id", "id", "product_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ledger_transfer_sources" ADD CONSTRAINT "ledger_transfer_sources_store_id_transfer_item_id_product__fkey" FOREIGN KEY ("store_id", "transfer_item_id", "product_id") REFERENCES "warehouse_transfer_items"("store_id", "id", "product_id") ON DELETE RESTRICT ON UPDATE CASCADE;
