DO $$ BEGIN
  CREATE TYPE "public"."service_order_segment_pack" AS ENUM(
    'security_monitoring',
    'hvac',
    'solar',
    'it_msp',
    'general'
  );
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  CREATE TYPE "public"."service_order_category" AS ENUM(
    'installation',
    'preventive',
    'corrective',
    'removal',
    'inspection',
    'quote'
  );
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  CREATE TYPE "public"."service_order_billing_mode" AS ENUM(
    'included_in_contract',
    'comodato',
    'warranty',
    'billable_now',
    'billable_next_cycle'
  );
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  CREATE TYPE "public"."service_order_status" AS ENUM(
    'open',
    'quote_pending',
    'scheduled',
    'en_route',
    'in_progress',
    'awaiting_parts',
    'awaiting_approval',
    'completed',
    'invoiced',
    'canceled'
  );
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  CREATE TYPE "public"."service_order_priority" AS ENUM('low', 'normal', 'high', 'urgent');
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  CREATE TYPE "public"."service_order_origin" AS ENUM(
    'manual',
    'recurring_contract',
    'qr_portal',
    'webhook'
  );
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  CREATE TYPE "public"."service_order_item_kind" AS ENUM('product', 'service');
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  CREATE TYPE "public"."service_order_item_approval_status" AS ENUM(
    'pre_approved',
    'pending_customer',
    'approved',
    'rejected'
  );
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  CREATE TYPE "public"."service_order_event_type" AS ENUM(
    'status_change',
    'comment_internal',
    'comment_public',
    'quote_sent',
    'quote_approved',
    'quote_rejected',
    'checkin',
    'checkout',
    'item_added',
    'stock_moved',
    'invoiced',
    'rated',
    'signed'
  );
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  CREATE TYPE "public"."service_order_visibility" AS ENUM('internal', 'public');
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  CREATE TYPE "public"."service_order_attachment_kind" AS ENUM(
    'photo_before',
    'photo_during',
    'photo_after',
    'photo_annotated',
    'voice_audio',
    'signature',
    'report_pdf',
    'document'
  );
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "service_order_sequences" (
  "company_id" uuid PRIMARY KEY NOT NULL,
  "current_number" integer DEFAULT 0 NOT NULL,
  "updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "service_order_sequences"
    ADD CONSTRAINT "service_order_sequences_company_id_companies_id_fk"
    FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id")
    ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "checklist_templates" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "company_id" uuid NOT NULL,
  "name" varchar(140) NOT NULL,
  "description" text,
  "segment_pack" "service_order_segment_pack",
  "items_schema" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "active" boolean DEFAULT true NOT NULL,
  "created_at" timestamp DEFAULT now() NOT NULL,
  "updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "checklist_templates"
    ADD CONSTRAINT "checklist_templates_company_id_companies_id_fk"
    FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id")
    ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "checklist_templates_company_id_idx"
  ON "checklist_templates" USING btree ("company_id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "service_order_types" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "company_id" uuid NOT NULL,
  "name" varchar(120) NOT NULL,
  "color" varchar(24) DEFAULT 'primary' NOT NULL,
  "category" "service_order_category" DEFAULT 'corrective' NOT NULL,
  "default_sla_response_hours" integer DEFAULT 4 NOT NULL,
  "default_sla_resolution_hours" integer DEFAULT 24 NOT NULL,
  "default_duration_minutes" integer DEFAULT 60 NOT NULL,
  "default_billing_mode" "service_order_billing_mode" DEFAULT 'billable_now' NOT NULL,
  "requires_quote_approval" boolean DEFAULT false NOT NULL,
  "default_checklist_template_id" uuid,
  "segment_pack" "service_order_segment_pack",
  "active" boolean DEFAULT true NOT NULL,
  "created_at" timestamp DEFAULT now() NOT NULL,
  "updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "service_order_types"
    ADD CONSTRAINT "service_order_types_company_id_companies_id_fk"
    FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id")
    ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "service_order_types"
    ADD CONSTRAINT "service_order_types_default_checklist_template_id_fk"
    FOREIGN KEY ("default_checklist_template_id") REFERENCES "public"."checklist_templates"("id")
    ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "service_order_types_company_id_idx"
  ON "service_order_types" USING btree ("company_id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "service_orders" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "company_id" uuid NOT NULL,
  "order_number" integer NOT NULL,
  "code" varchar(24) NOT NULL,
  "title" varchar(180) NOT NULL,
  "description" text,
  "client_id" uuid NOT NULL,
  "address_id" uuid,
  "contract_id" uuid,
  "primary_asset_unit_id" uuid,
  "type_id" uuid,
  "assigned_technician_id" text,
  "status" "service_order_status" DEFAULT 'open' NOT NULL,
  "priority" "service_order_priority" DEFAULT 'normal' NOT NULL,
  "origin" "service_order_origin" DEFAULT 'manual' NOT NULL,
  "external_ref" varchar(120),
  "sla_response_due_at" timestamp with time zone,
  "sla_resolution_due_at" timestamp with time zone,
  "scheduled_start_at" timestamp with time zone,
  "scheduled_end_at" timestamp with time zone,
  "estimated_duration_minutes" integer DEFAULT 60 NOT NULL,
  "en_route_at" timestamp with time zone,
  "checked_in_at" timestamp with time zone,
  "checked_in_lat" double precision,
  "checked_in_lng" double precision,
  "completed_at" timestamp with time zone,
  "labor_minutes" integer,
  "public_token" varchar(64) NOT NULL,
  "quote_valid_until" date,
  "quote_approved_at" timestamp with time zone,
  "quote_approved_by_name" varchar(140),
  "quote_approved_ip" varchar(64),
  "quote_rejection_reason" text,
  "technical_report" text,
  "customer_summary" text,
  "internal_notes" text,
  "customer_signed_at" timestamp with time zone,
  "customer_signed_by_name" varchar(140),
  "customer_signature_data_url" text,
  "customer_rating" smallint,
  "customer_feedback" text,
  "custom_fields" jsonb,
  "rework_of_service_order_id" uuid,
  "created_by_user_id" text,
  "archived_at" timestamp with time zone,
  "created_at" timestamp DEFAULT now() NOT NULL,
  "updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "service_orders"
    ADD CONSTRAINT "service_orders_company_id_companies_id_fk"
    FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id")
    ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "service_orders"
    ADD CONSTRAINT "service_orders_client_id_clients_id_fk"
    FOREIGN KEY ("client_id") REFERENCES "public"."clients"("id")
    ON DELETE restrict ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "service_orders"
    ADD CONSTRAINT "service_orders_address_id_addresses_id_fk"
    FOREIGN KEY ("address_id") REFERENCES "public"."addresses"("id")
    ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "service_orders"
    ADD CONSTRAINT "service_orders_contract_id_contracts_id_fk"
    FOREIGN KEY ("contract_id") REFERENCES "public"."contracts"("id")
    ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "service_orders"
    ADD CONSTRAINT "service_orders_primary_asset_unit_id_fk"
    FOREIGN KEY ("primary_asset_unit_id") REFERENCES "public"."asset_units"("id")
    ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "service_orders"
    ADD CONSTRAINT "service_orders_type_id_fk"
    FOREIGN KEY ("type_id") REFERENCES "public"."service_order_types"("id")
    ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "service_orders"
    ADD CONSTRAINT "service_orders_assigned_technician_id_user_id_fk"
    FOREIGN KEY ("assigned_technician_id") REFERENCES "public"."user"("id")
    ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "service_orders"
    ADD CONSTRAINT "service_orders_created_by_user_id_user_id_fk"
    FOREIGN KEY ("created_by_user_id") REFERENCES "public"."user"("id")
    ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "service_orders_company_id_idx"
  ON "service_orders" USING btree ("company_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "service_orders_client_id_idx"
  ON "service_orders" USING btree ("client_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "service_orders_technician_idx"
  ON "service_orders" USING btree ("company_id", "assigned_technician_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "service_orders_company_status_idx"
  ON "service_orders" USING btree ("company_id", "status");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "service_orders_scheduled_start_idx"
  ON "service_orders" USING btree ("company_id", "scheduled_start_at");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "service_orders_company_order_number_uidx"
  ON "service_orders" USING btree ("company_id", "order_number");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "service_orders_public_token_uidx"
  ON "service_orders" USING btree ("public_token");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "service_order_items" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "company_id" uuid NOT NULL,
  "service_order_id" uuid NOT NULL,
  "item_kind" "service_order_item_kind" NOT NULL,
  "product_id" uuid,
  "service_catalog_id" uuid,
  "asset_unit_id" uuid,
  "stock_location_id" uuid,
  "description" varchar(200) NOT NULL,
  "unit" varchar(12) DEFAULT 'UN' NOT NULL,
  "quantity" numeric(15, 4) NOT NULL,
  "unit_price" numeric(15, 4) DEFAULT '0' NOT NULL,
  "unit_cost" numeric(15, 4) DEFAULT '0' NOT NULL,
  "discount" numeric(12, 2) DEFAULT '0.00' NOT NULL,
  "total_price" numeric(12, 2) DEFAULT '0.00' NOT NULL,
  "serial_numbers" text[] DEFAULT ARRAY[]::text[] NOT NULL,
  "billing_mode" "service_order_billing_mode" DEFAULT 'billable_now' NOT NULL,
  "approval_status" "service_order_item_approval_status" DEFAULT 'pre_approved' NOT NULL,
  "stock_deducted_at" timestamp with time zone,
  "sales_order_id" uuid,
  "receivable_id" uuid,
  "created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "service_order_items"
    ADD CONSTRAINT "service_order_items_company_id_companies_id_fk"
    FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id")
    ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "service_order_items"
    ADD CONSTRAINT "service_order_items_service_order_id_fk"
    FOREIGN KEY ("service_order_id") REFERENCES "public"."service_orders"("id")
    ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "service_order_items"
    ADD CONSTRAINT "service_order_items_product_id_fk"
    FOREIGN KEY ("product_id") REFERENCES "public"."products"("id")
    ON DELETE restrict ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "service_order_items"
    ADD CONSTRAINT "service_order_items_service_catalog_id_fk"
    FOREIGN KEY ("service_catalog_id") REFERENCES "public"."service_catalog"("id")
    ON DELETE restrict ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "service_order_items"
    ADD CONSTRAINT "service_order_items_asset_unit_id_fk"
    FOREIGN KEY ("asset_unit_id") REFERENCES "public"."asset_units"("id")
    ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "service_order_items"
    ADD CONSTRAINT "service_order_items_stock_location_id_fk"
    FOREIGN KEY ("stock_location_id") REFERENCES "public"."stock_locations"("id")
    ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "service_order_items"
    ADD CONSTRAINT "service_order_items_sales_order_id_fk"
    FOREIGN KEY ("sales_order_id") REFERENCES "public"."sales_orders"("id")
    ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "service_order_items"
    ADD CONSTRAINT "service_order_items_receivable_id_fk"
    FOREIGN KEY ("receivable_id") REFERENCES "public"."accounts_receivable"("id")
    ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "service_order_items_company_id_idx"
  ON "service_order_items" USING btree ("company_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "service_order_items_service_order_id_idx"
  ON "service_order_items" USING btree ("service_order_id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "service_order_checklists" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "company_id" uuid NOT NULL,
  "service_order_id" uuid NOT NULL,
  "template_id" uuid,
  "title" varchar(140) NOT NULL,
  "items" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "completed_count" integer DEFAULT 0 NOT NULL,
  "total_count" integer DEFAULT 0 NOT NULL,
  "has_non_conformity" boolean DEFAULT false NOT NULL,
  "created_at" timestamp DEFAULT now() NOT NULL,
  "updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "service_order_checklists"
    ADD CONSTRAINT "service_order_checklists_company_id_fk"
    FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id")
    ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "service_order_checklists"
    ADD CONSTRAINT "service_order_checklists_service_order_id_fk"
    FOREIGN KEY ("service_order_id") REFERENCES "public"."service_orders"("id")
    ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "service_order_checklists"
    ADD CONSTRAINT "service_order_checklists_template_id_fk"
    FOREIGN KEY ("template_id") REFERENCES "public"."checklist_templates"("id")
    ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "service_order_checklists_company_id_idx"
  ON "service_order_checklists" USING btree ("company_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "service_order_checklists_service_order_id_idx"
  ON "service_order_checklists" USING btree ("service_order_id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "service_order_events" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "company_id" uuid NOT NULL,
  "service_order_id" uuid NOT NULL,
  "event_type" "service_order_event_type" NOT NULL,
  "visibility" "service_order_visibility" DEFAULT 'internal' NOT NULL,
  "actor_user_id" text,
  "actor_label" varchar(140),
  "message" text NOT NULL,
  "payload" jsonb,
  "created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "service_order_events"
    ADD CONSTRAINT "service_order_events_company_id_fk"
    FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id")
    ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "service_order_events"
    ADD CONSTRAINT "service_order_events_service_order_id_fk"
    FOREIGN KEY ("service_order_id") REFERENCES "public"."service_orders"("id")
    ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "service_order_events"
    ADD CONSTRAINT "service_order_events_actor_user_id_fk"
    FOREIGN KEY ("actor_user_id") REFERENCES "public"."user"("id")
    ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "service_order_events_company_id_idx"
  ON "service_order_events" USING btree ("company_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "service_order_events_service_order_created_idx"
  ON "service_order_events" USING btree ("service_order_id", "created_at");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "service_order_attachments" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "company_id" uuid NOT NULL,
  "service_order_id" uuid NOT NULL,
  "kind" "service_order_attachment_kind" DEFAULT 'photo_after' NOT NULL,
  "visibility" "service_order_visibility" DEFAULT 'public' NOT NULL,
  "file_key" text NOT NULL,
  "file_name" text NOT NULL,
  "mime_type" varchar(120) NOT NULL,
  "file_size" integer DEFAULT 0 NOT NULL,
  "caption" text,
  "uploaded_by_user_id" text,
  "created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "service_order_attachments"
    ADD CONSTRAINT "service_order_attachments_company_id_fk"
    FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id")
    ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "service_order_attachments"
    ADD CONSTRAINT "service_order_attachments_service_order_id_fk"
    FOREIGN KEY ("service_order_id") REFERENCES "public"."service_orders"("id")
    ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "service_order_attachments"
    ADD CONSTRAINT "service_order_attachments_uploaded_by_user_id_fk"
    FOREIGN KEY ("uploaded_by_user_id") REFERENCES "public"."user"("id")
    ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "service_order_attachments_company_id_idx"
  ON "service_order_attachments" USING btree ("company_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "service_order_attachments_service_order_id_idx"
  ON "service_order_attachments" USING btree ("service_order_id");
--> statement-breakpoint
ALTER TABLE "stock_movements"
  ADD COLUMN IF NOT EXISTS "service_order_id" uuid;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "stock_movements"
    ADD CONSTRAINT "stock_movements_service_order_id_fk"
    FOREIGN KEY ("service_order_id") REFERENCES "public"."service_orders"("id")
    ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
ALTER TABLE "sales_orders"
  ADD COLUMN IF NOT EXISTS "service_order_id" uuid;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "sales_orders"
    ADD CONSTRAINT "sales_orders_service_order_id_fk"
    FOREIGN KEY ("service_order_id") REFERENCES "public"."service_orders"("id")
    ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
ALTER TABLE "accounts_receivable"
  ADD COLUMN IF NOT EXISTS "service_order_id" uuid;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "accounts_receivable"
    ADD CONSTRAINT "accounts_receivable_service_order_id_fk"
    FOREIGN KEY ("service_order_id") REFERENCES "public"."service_orders"("id")
    ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
