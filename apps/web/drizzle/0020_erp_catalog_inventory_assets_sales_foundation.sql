ALTER TYPE "public"."company_role" ADD VALUE IF NOT EXISTS 'technician';
--> statement-breakpoint
ALTER TABLE "company_members"
  ADD COLUMN IF NOT EXISTS "phone" text;
--> statement-breakpoint
ALTER TABLE "company_members"
  ADD COLUMN IF NOT EXISTS "hourly_cost" numeric(10, 2);
--> statement-breakpoint
ALTER TABLE "company_members"
  ADD COLUMN IF NOT EXISTS "is_active_field_tech" boolean DEFAULT false NOT NULL;
--> statement-breakpoint
DO $$ BEGIN
  CREATE TYPE "public"."product_status" AS ENUM('active', 'inactive');
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  CREATE TYPE "public"."service_catalog_status" AS ENUM('active', 'inactive');
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  CREATE TYPE "public"."service_catalog_unit" AS ENUM('HR', 'UN', 'VISITA', 'PONTO');
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  CREATE TYPE "public"."stock_location_type" AS ENUM('warehouse', 'technician_van', 'rma');
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  CREATE TYPE "public"."stock_movement_type" AS ENUM(
    'in_purchase',
    'in_return',
    'out_sale',
    'out_service_order',
    'transfer_out',
    'transfer_in',
    'adjustment',
    'rma_in',
    'rma_out'
  );
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  CREATE TYPE "public"."asset_ownership_type" AS ENUM(
    'company_stock',
    'sold_to_client',
    'comodato',
    'rented',
    'client_owned'
  );
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  CREATE TYPE "public"."asset_status" AS ENUM(
    'in_stock',
    'with_technician',
    'installed',
    'in_maintenance',
    'rma_warranty',
    'retired'
  );
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  CREATE TYPE "public"."sales_order_operation_type" AS ENUM(
    'sale',
    'return',
    'comodato',
    'warranty_shipment',
    'demonstration'
  );
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  CREATE TYPE "public"."sales_order_status" AS ENUM(
    'draft',
    'confirmed',
    'invoiced',
    'canceled'
  );
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "products" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "company_id" uuid NOT NULL,
  "status" "product_status" DEFAULT 'active' NOT NULL,
  "sku" varchar(64) NOT NULL,
  "name" varchar(120) NOT NULL,
  "description" text,
  "brand" varchar(80),
  "model_name" varchar(80),
  "gtin" varchar(14),
  "unit" varchar(6) DEFAULT 'UN' NOT NULL,
  "unit_price" numeric(15, 4) DEFAULT '0' NOT NULL,
  "cost_price" numeric(15, 4) DEFAULT '0' NOT NULL,
  "net_weight_kg" numeric(12, 3),
  "gross_weight_kg" numeric(12, 3),
  "tracks_serial_number" boolean DEFAULT false NOT NULL,
  "warranty_months" integer DEFAULT 0 NOT NULL,
  "min_stock_qty" numeric(15, 4) DEFAULT '0' NOT NULL,
  "ncm" varchar(8),
  "cest" varchar(7),
  "origin" smallint DEFAULT 0 NOT NULL,
  "cfop_internal" varchar(4),
  "cfop_interstate" varchar(4),
  "csosn" varchar(3),
  "icms_cst" varchar(2),
  "icms_rate" numeric(6, 4),
  "icms_reduction_percent" numeric(6, 4),
  "ipi_cst" varchar(2),
  "ipi_rate" numeric(6, 4),
  "ipi_cenq" varchar(3),
  "pis_cst" varchar(2),
  "cofins_cst" varchar(2),
  "ibs_cbs_cst" varchar(3),
  "c_class_trib" varchar(10),
  "default_category_id" uuid,
  "archived_at" timestamp with time zone,
  "created_at" timestamp DEFAULT now() NOT NULL,
  "updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "products"
    ADD CONSTRAINT "products_company_id_companies_id_fk"
    FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id")
    ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "products"
    ADD CONSTRAINT "products_default_category_id_financial_categories_id_fk"
    FOREIGN KEY ("default_category_id") REFERENCES "public"."financial_categories"("id")
    ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "products_company_id_idx"
  ON "products" USING btree ("company_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "products_company_status_idx"
  ON "products" USING btree ("company_id", "status");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "products_company_sku_uidx"
  ON "products" USING btree ("company_id", "sku");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "service_catalog" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "company_id" uuid NOT NULL,
  "status" "service_catalog_status" DEFAULT 'active' NOT NULL,
  "code" varchar(48) NOT NULL,
  "name" varchar(140) NOT NULL,
  "description" text,
  "unit" "service_catalog_unit" DEFAULT 'VISITA' NOT NULL,
  "unit_price" numeric(15, 2) DEFAULT '0.00' NOT NULL,
  "estimated_cost" numeric(15, 2) DEFAULT '0.00' NOT NULL,
  "estimated_duration_minutes" integer DEFAULT 60 NOT NULL,
  "issuer_service_profile_id" uuid,
  "default_category_id" uuid,
  "archived_at" timestamp with time zone,
  "created_at" timestamp DEFAULT now() NOT NULL,
  "updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "service_catalog"
    ADD CONSTRAINT "service_catalog_company_id_companies_id_fk"
    FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id")
    ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "service_catalog"
    ADD CONSTRAINT "service_catalog_issuer_service_profile_id_fk"
    FOREIGN KEY ("issuer_service_profile_id") REFERENCES "public"."issuer_service_profiles"("id")
    ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "service_catalog"
    ADD CONSTRAINT "service_catalog_default_category_id_fk"
    FOREIGN KEY ("default_category_id") REFERENCES "public"."financial_categories"("id")
    ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "service_catalog_company_id_idx"
  ON "service_catalog" USING btree ("company_id");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "service_catalog_company_code_uidx"
  ON "service_catalog" USING btree ("company_id", "code");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "stock_locations" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "company_id" uuid NOT NULL,
  "name" varchar(120) NOT NULL,
  "code" varchar(48),
  "type" "stock_location_type" DEFAULT 'warehouse' NOT NULL,
  "technician_user_id" text,
  "is_default" boolean DEFAULT false NOT NULL,
  "active" boolean DEFAULT true NOT NULL,
  "notes" text,
  "created_at" timestamp DEFAULT now() NOT NULL,
  "updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "stock_locations"
    ADD CONSTRAINT "stock_locations_company_id_companies_id_fk"
    FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id")
    ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "stock_locations"
    ADD CONSTRAINT "stock_locations_technician_user_id_user_id_fk"
    FOREIGN KEY ("technician_user_id") REFERENCES "public"."user"("id")
    ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "stock_locations_company_id_idx"
  ON "stock_locations" USING btree ("company_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "stock_locations_technician_user_id_idx"
  ON "stock_locations" USING btree ("technician_user_id");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "stock_locations_company_default_uidx"
  ON "stock_locations" USING btree ("company_id")
  WHERE ("is_default" = true);
--> statement-breakpoint
INSERT INTO "stock_locations" ("company_id", "name", "code", "type", "is_default", "active")
SELECT c."id", 'Estoque Principal', 'MAIN', 'warehouse', true, true
FROM "companies" c
WHERE NOT EXISTS (
  SELECT 1 FROM "stock_locations" sl
  WHERE sl."company_id" = c."id" AND sl."is_default" = true
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "stock_balances" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "company_id" uuid NOT NULL,
  "product_id" uuid NOT NULL,
  "location_id" uuid NOT NULL,
  "quantity" numeric(15, 4) DEFAULT '0' NOT NULL,
  "reserved_quantity" numeric(15, 4) DEFAULT '0' NOT NULL,
  "updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "stock_balances"
    ADD CONSTRAINT "stock_balances_company_id_companies_id_fk"
    FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id")
    ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "stock_balances"
    ADD CONSTRAINT "stock_balances_product_id_products_id_fk"
    FOREIGN KEY ("product_id") REFERENCES "public"."products"("id")
    ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "stock_balances"
    ADD CONSTRAINT "stock_balances_location_id_stock_locations_id_fk"
    FOREIGN KEY ("location_id") REFERENCES "public"."stock_locations"("id")
    ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "stock_balances_company_id_idx"
  ON "stock_balances" USING btree ("company_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "stock_balances_location_id_idx"
  ON "stock_balances" USING btree ("location_id");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "stock_balances_company_product_location_uidx"
  ON "stock_balances" USING btree ("company_id", "product_id", "location_id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "sales_orders" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "company_id" uuid NOT NULL,
  "order_number" integer NOT NULL,
  "client_id" uuid NOT NULL,
  "issuer_id" uuid,
  "stock_location_id" uuid,
  "operation_type" "sales_order_operation_type" DEFAULT 'sale' NOT NULL,
  "nat_op" varchar(60) DEFAULT 'Venda de mercadoria' NOT NULL,
  "status" "sales_order_status" DEFAULT 'draft' NOT NULL,
  "freight_mode" varchar(2) DEFAULT '9' NOT NULL,
  "carrier_name" text,
  "carrier_document" varchar(20),
  "volumes_count" integer,
  "freight_amount" numeric(12, 2) DEFAULT '0.00' NOT NULL,
  "insurance_amount" numeric(12, 2) DEFAULT '0.00' NOT NULL,
  "discount_amount" numeric(12, 2) DEFAULT '0.00' NOT NULL,
  "other_amount" numeric(12, 2) DEFAULT '0.00' NOT NULL,
  "total_products_amount" numeric(12, 2) DEFAULT '0.00' NOT NULL,
  "total_order_amount" numeric(12, 2) DEFAULT '0.00' NOT NULL,
  "payment_method" varchar(24) DEFAULT 'boleto' NOT NULL,
  "installments_count" integer DEFAULT 1 NOT NULL,
  "first_due_date" date,
  "bank_account_id" uuid,
  "category_id" uuid,
  "cost_center_id" uuid,
  "notes" text,
  "additional_info" text,
  "confirmed_at" timestamp with time zone,
  "canceled_at" timestamp with time zone,
  "archived_at" timestamp with time zone,
  "created_at" timestamp DEFAULT now() NOT NULL,
  "updated_at" timestamp DEFAULT now() NOT NULL,
  CONSTRAINT "sales_orders_payment_method_check"
    CHECK ("payment_method" IN ('pix', 'boleto', 'transfer', 'cash', 'credit_card', 'debit_card', 'other')),
  CONSTRAINT "sales_orders_installments_check" CHECK ("installments_count" >= 1)
);
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "sales_orders"
    ADD CONSTRAINT "sales_orders_company_id_companies_id_fk"
    FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id")
    ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "sales_orders"
    ADD CONSTRAINT "sales_orders_client_id_clients_id_fk"
    FOREIGN KEY ("client_id") REFERENCES "public"."clients"("id")
    ON DELETE restrict ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "sales_orders"
    ADD CONSTRAINT "sales_orders_issuer_id_issuers_id_fk"
    FOREIGN KEY ("issuer_id") REFERENCES "public"."issuers"("id")
    ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "sales_orders"
    ADD CONSTRAINT "sales_orders_stock_location_id_stock_locations_id_fk"
    FOREIGN KEY ("stock_location_id") REFERENCES "public"."stock_locations"("id")
    ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "sales_orders"
    ADD CONSTRAINT "sales_orders_bank_account_id_bank_accounts_id_fk"
    FOREIGN KEY ("bank_account_id") REFERENCES "public"."bank_accounts"("id")
    ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "sales_orders"
    ADD CONSTRAINT "sales_orders_category_id_financial_categories_id_fk"
    FOREIGN KEY ("category_id") REFERENCES "public"."financial_categories"("id")
    ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "sales_orders"
    ADD CONSTRAINT "sales_orders_cost_center_id_cost_centers_id_fk"
    FOREIGN KEY ("cost_center_id") REFERENCES "public"."cost_centers"("id")
    ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sales_orders_company_id_idx"
  ON "sales_orders" USING btree ("company_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sales_orders_client_id_idx"
  ON "sales_orders" USING btree ("client_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sales_orders_company_status_idx"
  ON "sales_orders" USING btree ("company_id", "status");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "sales_orders_company_order_number_uidx"
  ON "sales_orders" USING btree ("company_id", "order_number");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "sales_order_items" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "company_id" uuid NOT NULL,
  "sales_order_id" uuid NOT NULL,
  "product_id" uuid NOT NULL,
  "line_number" integer NOT NULL,
  "sku" varchar(64) NOT NULL,
  "description" varchar(160) NOT NULL,
  "ncm" varchar(8),
  "cest" varchar(7),
  "cfop" varchar(4),
  "unit" varchar(6) DEFAULT 'UN' NOT NULL,
  "quantity" numeric(15, 4) NOT NULL,
  "unit_price" numeric(15, 4) NOT NULL,
  "unit_cost" numeric(15, 4) DEFAULT '0' NOT NULL,
  "discount" numeric(12, 2) DEFAULT '0.00' NOT NULL,
  "total_price" numeric(12, 2) NOT NULL,
  "serial_numbers" text[] DEFAULT ARRAY[]::text[] NOT NULL,
  "fiscal_snapshot" jsonb,
  "created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "sales_order_items"
    ADD CONSTRAINT "sales_order_items_company_id_companies_id_fk"
    FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id")
    ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "sales_order_items"
    ADD CONSTRAINT "sales_order_items_sales_order_id_sales_orders_id_fk"
    FOREIGN KEY ("sales_order_id") REFERENCES "public"."sales_orders"("id")
    ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "sales_order_items"
    ADD CONSTRAINT "sales_order_items_product_id_products_id_fk"
    FOREIGN KEY ("product_id") REFERENCES "public"."products"("id")
    ON DELETE restrict ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sales_order_items_company_id_idx"
  ON "sales_order_items" USING btree ("company_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sales_order_items_sales_order_id_idx"
  ON "sales_order_items" USING btree ("sales_order_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sales_order_items_product_id_idx"
  ON "sales_order_items" USING btree ("product_id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "stock_movements" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "company_id" uuid NOT NULL,
  "product_id" uuid NOT NULL,
  "location_id" uuid NOT NULL,
  "counterparty_location_id" uuid,
  "movement_type" "stock_movement_type" NOT NULL,
  "quantity_delta" numeric(15, 4) NOT NULL,
  "balance_after" numeric(15, 4) NOT NULL,
  "unit_cost" numeric(15, 4),
  "serial_numbers" text[] DEFAULT ARRAY[]::text[] NOT NULL,
  "sales_order_id" uuid,
  "notes" text,
  "created_by_user_id" text,
  "created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "stock_movements"
    ADD CONSTRAINT "stock_movements_company_id_companies_id_fk"
    FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id")
    ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "stock_movements"
    ADD CONSTRAINT "stock_movements_product_id_products_id_fk"
    FOREIGN KEY ("product_id") REFERENCES "public"."products"("id")
    ON DELETE restrict ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "stock_movements"
    ADD CONSTRAINT "stock_movements_location_id_stock_locations_id_fk"
    FOREIGN KEY ("location_id") REFERENCES "public"."stock_locations"("id")
    ON DELETE restrict ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "stock_movements"
    ADD CONSTRAINT "stock_movements_counterparty_location_id_stock_locations_id_fk"
    FOREIGN KEY ("counterparty_location_id") REFERENCES "public"."stock_locations"("id")
    ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "stock_movements"
    ADD CONSTRAINT "stock_movements_sales_order_id_sales_orders_id_fk"
    FOREIGN KEY ("sales_order_id") REFERENCES "public"."sales_orders"("id")
    ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "stock_movements"
    ADD CONSTRAINT "stock_movements_created_by_user_id_user_id_fk"
    FOREIGN KEY ("created_by_user_id") REFERENCES "public"."user"("id")
    ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "stock_movements_company_id_idx"
  ON "stock_movements" USING btree ("company_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "stock_movements_product_location_idx"
  ON "stock_movements" USING btree ("product_id", "location_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "stock_movements_sales_order_id_idx"
  ON "stock_movements" USING btree ("sales_order_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "stock_movements_company_created_idx"
  ON "stock_movements" USING btree ("company_id", "created_at");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "asset_units" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "company_id" uuid NOT NULL,
  "product_id" uuid,
  "name" varchar(140) NOT NULL,
  "brand" varchar(80),
  "model_name" varchar(80),
  "serial_number" varchar(120),
  "imei_or_mac" varchar(80),
  "qr_code_token" varchar(64) NOT NULL,
  "ownership_type" "asset_ownership_type" DEFAULT 'comodato' NOT NULL,
  "status" "asset_status" DEFAULT 'installed' NOT NULL,
  "stock_location_id" uuid,
  "client_id" uuid,
  "address_id" uuid,
  "contract_id" uuid,
  "installed_at" date,
  "warranty_ends_at" date,
  "metadata" jsonb,
  "notes" text,
  "archived_at" timestamp with time zone,
  "created_at" timestamp DEFAULT now() NOT NULL,
  "updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "asset_units"
    ADD CONSTRAINT "asset_units_company_id_companies_id_fk"
    FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id")
    ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "asset_units"
    ADD CONSTRAINT "asset_units_product_id_products_id_fk"
    FOREIGN KEY ("product_id") REFERENCES "public"."products"("id")
    ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "asset_units"
    ADD CONSTRAINT "asset_units_stock_location_id_stock_locations_id_fk"
    FOREIGN KEY ("stock_location_id") REFERENCES "public"."stock_locations"("id")
    ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "asset_units"
    ADD CONSTRAINT "asset_units_client_id_clients_id_fk"
    FOREIGN KEY ("client_id") REFERENCES "public"."clients"("id")
    ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "asset_units"
    ADD CONSTRAINT "asset_units_address_id_addresses_id_fk"
    FOREIGN KEY ("address_id") REFERENCES "public"."addresses"("id")
    ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "asset_units"
    ADD CONSTRAINT "asset_units_contract_id_contracts_id_fk"
    FOREIGN KEY ("contract_id") REFERENCES "public"."contracts"("id")
    ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "asset_units_company_id_idx"
  ON "asset_units" USING btree ("company_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "asset_units_client_id_idx"
  ON "asset_units" USING btree ("client_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "asset_units_contract_id_idx"
  ON "asset_units" USING btree ("contract_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "asset_units_company_status_idx"
  ON "asset_units" USING btree ("company_id", "status");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "asset_units_qr_code_token_uidx"
  ON "asset_units" USING btree ("qr_code_token");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "asset_units_company_serial_uidx"
  ON "asset_units" USING btree ("company_id", "serial_number")
  WHERE ("serial_number" IS NOT NULL AND "archived_at" IS NULL);
--> statement-breakpoint
ALTER TABLE "accounts_receivable"
  ADD COLUMN IF NOT EXISTS "sales_order_id" uuid;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "accounts_receivable"
    ADD CONSTRAINT "accounts_receivable_sales_order_id_sales_orders_id_fk"
    FOREIGN KEY ("sales_order_id") REFERENCES "public"."sales_orders"("id")
    ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "accounts_receivable_sales_order_id_idx"
  ON "accounts_receivable" USING btree ("sales_order_id");
--> statement-breakpoint
ALTER TABLE "accounts_receivable"
  DROP CONSTRAINT IF EXISTS "ar_origin_check";
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "accounts_receivable"
    ADD CONSTRAINT "ar_origin_check"
    CHECK ("origin" IN ('batch_billing', 'manual', 'sales_order', 'service_order'));
EXCEPTION WHEN duplicate_object THEN null;
END $$;
