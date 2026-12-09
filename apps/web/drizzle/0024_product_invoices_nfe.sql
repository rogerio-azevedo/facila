DO $$ BEGIN
  CREATE TYPE "public"."product_invoice_status" AS ENUM(
    'draft',
    'queued',
    'processing',
    'authorized',
    'rejected',
    'denied',
    'retry_pending',
    'reconciliation_required',
    'manual_review',
    'cancelling',
    'cancelled',
    'discarded'
  );
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  CREATE TYPE "public"."product_invoice_event_type" AS ENUM('cancellation', 'correction_letter');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  CREATE TYPE "public"."product_invoice_event_status" AS ENUM('pending', 'authorized', 'rejected');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "issuer_nfe_settings" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "company_id" uuid NOT NULL REFERENCES "companies"("id") ON DELETE cascade,
  "issuer_id" uuid NOT NULL REFERENCES "issuers"("id") ON DELETE cascade,
  "enabled" boolean DEFAULT false NOT NULL,
  "crt" smallint DEFAULT 1 NOT NULL,
  "nfe_environment" "issuer_environment" DEFAULT 'homologacao' NOT NULL,
  "default_series" integer DEFAULT 1 NOT NULL,
  "default_nat_op" varchar(60) DEFAULT 'Venda de mercadoria' NOT NULL,
  "default_csosn" varchar(3) DEFAULT '102' NOT NULL,
  "default_icms_cst" varchar(2) DEFAULT '00' NOT NULL,
  "default_origin" smallint DEFAULT 0 NOT NULL,
  "p_cred_sn" numeric(7, 4) DEFAULT '0' NOT NULL,
  "default_pis_cst" varchar(2) DEFAULT '49' NOT NULL,
  "default_cofins_cst" varchar(2) DEFAULT '49' NOT NULL,
  "default_ipi_cst" varchar(2) DEFAULT '53' NOT NULL,
  "default_ipi_cenq" varchar(3) DEFAULT '999' NOT NULL,
  "resp_tec_cnpj" varchar(14),
  "resp_tec_contact" varchar(60),
  "resp_tec_email" varchar(60),
  "resp_tec_phone" varchar(14),
  "ie_check_status" varchar(32),
  "ie_check_message" text,
  "ie_checked_at" timestamp,
  "created_at" timestamp DEFAULT now() NOT NULL,
  "updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "issuer_nfe_settings_issuer_uidx" ON "issuer_nfe_settings" USING btree ("issuer_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "issuer_nfe_settings_company_idx" ON "issuer_nfe_settings" USING btree ("company_id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "fiscal_number_sequences" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "company_id" uuid NOT NULL REFERENCES "companies"("id") ON DELETE cascade,
  "issuer_id" uuid NOT NULL REFERENCES "issuers"("id") ON DELETE cascade,
  "environment" "issuer_environment" DEFAULT 'homologacao' NOT NULL,
  "model" varchar(2) DEFAULT '55' NOT NULL,
  "series" integer DEFAULT 1 NOT NULL,
  "current_number" integer DEFAULT 0 NOT NULL,
  "updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "fiscal_number_sequences_scope_uidx" ON "fiscal_number_sequences" USING btree ("issuer_id","environment","model","series");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "product_invoices" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "company_id" uuid NOT NULL REFERENCES "companies"("id") ON DELETE cascade,
  "issuer_id" uuid NOT NULL REFERENCES "issuers"("id") ON DELETE restrict,
  "client_id" uuid NOT NULL REFERENCES "clients"("id") ON DELETE restrict,
  "sales_order_id" uuid REFERENCES "sales_orders"("id") ON DELETE set null,
  "service_order_id" uuid REFERENCES "service_orders"("id") ON DELETE set null,
  "environment" "issuer_environment" DEFAULT 'homologacao' NOT NULL,
  "model" varchar(2) DEFAULT '55' NOT NULL,
  "series" integer DEFAULT 1 NOT NULL,
  "number" integer NOT NULL,
  "access_key" varchar(44),
  "c_nf" varchar(8),
  "tp_emis" smallint DEFAULT 1 NOT NULL,
  "fin_nfe" smallint DEFAULT 1 NOT NULL,
  "referenced_access_key" varchar(44),
  "nat_op" varchar(60) DEFAULT 'Venda de mercadoria' NOT NULL,
  "id_dest" smallint DEFAULT 1 NOT NULL,
  "ind_final" smallint DEFAULT 1 NOT NULL,
  "ind_pres" smallint DEFAULT 1 NOT NULL,
  "issued_at" timestamp DEFAULT now() NOT NULL,
  "status" "product_invoice_status" DEFAULT 'draft' NOT NULL,
  "idempotency_key" varchar(80),
  "transmitted_at" timestamp,
  "authority" varchar(16),
  "c_stat" varchar(8),
  "x_motivo" text,
  "protocol" varchar(32),
  "receipt_number" varchar(32),
  "authorized_at" timestamp,
  "canceled_at" timestamp,
  "reconcile_attempts" integer DEFAULT 0 NOT NULL,
  "next_check_at" timestamp,
  "signed_xml_key" text,
  "nfe_proc_xml_key" text,
  "danfe_pdf_key" text,
  "recipient_snapshot" jsonb,
  "totals_snapshot" jsonb,
  "transport_snapshot" jsonb,
  "payment_snapshot" jsonb,
  "billing_duplicates_snapshot" jsonb,
  "additional_info" text,
  "archived_at" timestamp with time zone,
  "created_at" timestamp DEFAULT now() NOT NULL,
  "updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "product_invoices_company_idx" ON "product_invoices" USING btree ("company_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "product_invoices_issuer_env_idx" ON "product_invoices" USING btree ("issuer_id","environment","series","number");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "product_invoices_status_idx" ON "product_invoices" USING btree ("company_id","status");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "product_invoices_sales_order_idx" ON "product_invoices" USING btree ("sales_order_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "product_invoices_service_order_idx" ON "product_invoices" USING btree ("service_order_id");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "product_invoices_issuer_seq_uidx" ON "product_invoices" USING btree ("issuer_id","environment","model","series","number");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "product_invoices_access_key_uidx" ON "product_invoices" USING btree ("access_key");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "product_invoice_items" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "company_id" uuid NOT NULL REFERENCES "companies"("id") ON DELETE cascade,
  "product_invoice_id" uuid NOT NULL REFERENCES "product_invoices"("id") ON DELETE cascade,
  "product_id" uuid REFERENCES "products"("id") ON DELETE set null,
  "line_number" integer NOT NULL,
  "sku" varchar(64) NOT NULL,
  "gtin" varchar(14),
  "description" varchar(120) NOT NULL,
  "ncm" varchar(8) NOT NULL,
  "cest" varchar(7),
  "cfop" varchar(4) NOT NULL,
  "unit" varchar(6) DEFAULT 'UN' NOT NULL,
  "quantity" numeric(15, 4) NOT NULL,
  "unit_price" numeric(15, 4) NOT NULL,
  "discount" numeric(12, 2) DEFAULT '0.00' NOT NULL,
  "freight" numeric(12, 2) DEFAULT '0.00' NOT NULL,
  "insurance" numeric(12, 2) DEFAULT '0.00' NOT NULL,
  "other" numeric(12, 2) DEFAULT '0.00' NOT NULL,
  "total_price" numeric(12, 2) NOT NULL,
  "origin" smallint DEFAULT 0 NOT NULL,
  "csosn" varchar(3),
  "icms_cst" varchar(2),
  "pis_cst" varchar(2) DEFAULT '49' NOT NULL,
  "cofins_cst" varchar(2) DEFAULT '49' NOT NULL,
  "ipi_cst" varchar(2),
  "serial_numbers" text[] DEFAULT ARRAY[]::text[] NOT NULL,
  "inf_ad_prod" text,
  "tax_snapshot" jsonb,
  "created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "product_invoice_items_invoice_idx" ON "product_invoice_items" USING btree ("product_invoice_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "product_invoice_items_company_idx" ON "product_invoice_items" USING btree ("company_id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "product_invoice_events" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "company_id" uuid NOT NULL REFERENCES "companies"("id") ON DELETE cascade,
  "product_invoice_id" uuid NOT NULL REFERENCES "product_invoices"("id") ON DELETE cascade,
  "event_type" "product_invoice_event_type" NOT NULL,
  "tp_evento" varchar(6) NOT NULL,
  "seq_number" integer DEFAULT 1 NOT NULL,
  "status" "product_invoice_event_status" DEFAULT 'pending' NOT NULL,
  "text_content" text NOT NULL,
  "c_stat" varchar(8),
  "x_motivo" text,
  "protocol" varchar(32),
  "proc_evento_xml_key" text,
  "created_by_user_id" text REFERENCES "user"("id") ON DELETE set null,
  "created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "product_invoice_events_invoice_idx" ON "product_invoice_events" USING btree ("product_invoice_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "product_invoice_events_company_idx" ON "product_invoice_events" USING btree ("company_id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "product_invoice_inutilizations" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "company_id" uuid NOT NULL REFERENCES "companies"("id") ON DELETE cascade,
  "issuer_id" uuid NOT NULL REFERENCES "issuers"("id") ON DELETE cascade,
  "environment" "issuer_environment" DEFAULT 'homologacao' NOT NULL,
  "model" varchar(2) DEFAULT '55' NOT NULL,
  "year" smallint NOT NULL,
  "series" integer NOT NULL,
  "start_number" integer NOT NULL,
  "end_number" integer NOT NULL,
  "justification" text NOT NULL,
  "status" "product_invoice_event_status" DEFAULT 'pending' NOT NULL,
  "c_stat" varchar(8),
  "x_motivo" text,
  "protocol" varchar(32),
  "proc_inut_xml_key" text,
  "created_by_user_id" text REFERENCES "user"("id") ON DELETE set null,
  "created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "product_invoice_inut_company_idx" ON "product_invoice_inutilizations" USING btree ("company_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "product_invoice_inut_issuer_idx" ON "product_invoice_inutilizations" USING btree ("issuer_id","environment","series");
--> statement-breakpoint
ALTER TABLE "sales_orders" ADD COLUMN IF NOT EXISTS "active_product_invoice_id" uuid REFERENCES "product_invoices"("id") ON DELETE set null;
--> statement-breakpoint
ALTER TABLE "accounts_receivable" ADD COLUMN IF NOT EXISTS "active_product_invoice_id" uuid REFERENCES "product_invoices"("id") ON DELETE set null;
