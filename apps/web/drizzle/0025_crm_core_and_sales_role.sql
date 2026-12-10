ALTER TYPE "public"."company_role" ADD VALUE IF NOT EXISTS 'sales';
--> statement-breakpoint
DO $$ BEGIN
  CREATE TYPE "public"."crm_stage_kind" AS ENUM('open', 'won', 'lost');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  CREATE TYPE "public"."crm_geocode_status" AS ENUM('pending', 'resolved', 'approximate', 'failed', 'manual');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  CREATE TYPE "public"."crm_sale_type" AS ENUM('product', 'one_time_service', 'recurring_service', 'mixed');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  CREATE TYPE "public"."crm_opportunity_status" AS ENUM('open', 'won', 'lost');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  CREATE TYPE "public"."crm_conversion_status" AS ENUM('none', 'pending_registration', 'linked');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  CREATE TYPE "public"."crm_activity_type" AS ENUM('call', 'whatsapp', 'email', 'visit', 'meeting', 'task', 'note');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  CREATE TYPE "public"."crm_activity_status" AS ENUM('pending', 'completed', 'canceled');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  CREATE TYPE "public"."crm_proposal_status" AS ENUM('draft', 'sent', 'viewed', 'accepted', 'rejected', 'expired', 'superseded');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  CREATE TYPE "public"."crm_proposal_item_kind" AS ENUM('product', 'service', 'custom');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  CREATE TYPE "public"."crm_proposal_billing_kind" AS ENUM('one_time', 'recurring');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  CREATE TYPE "public"."crm_opportunity_link_target" AS ENUM('sales_order', 'contract', 'service_order');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "company_crm_settings" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "company_id" uuid NOT NULL REFERENCES "companies"("id") ON DELETE cascade,
  "enabled" boolean DEFAULT true NOT NULL,
  "allow_sales_create_client" boolean DEFAULT true NOT NULL,
  "allow_sales_view_team_analytics" boolean DEFAULT false NOT NULL,
  "default_first_response_sla_minutes" integer DEFAULT 120 NOT NULL,
  "inactive_client_days" integer DEFAULT 90 NOT NULL,
  "proposal_valid_days_default" integer DEFAULT 7 NOT NULL,
  "whatsapp_default_template" text DEFAULT 'Olá {{contato}}, aqui é {{vendedor}} da {{empresa}}. Tudo bem?' NOT NULL,
  "proposal_terms_default" text,
  "timezone" varchar(64) DEFAULT 'America/Sao_Paulo' NOT NULL,
  "updated_by_user_id" text REFERENCES "user"("id") ON DELETE set null,
  "created_at" timestamp DEFAULT now() NOT NULL,
  "updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "company_crm_settings_company_uidx" ON "company_crm_settings" USING btree ("company_id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "crm_pipelines" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "company_id" uuid NOT NULL REFERENCES "companies"("id") ON DELETE cascade,
  "name" varchar(100) NOT NULL,
  "description" text,
  "is_default" boolean DEFAULT false NOT NULL,
  "position" integer DEFAULT 0 NOT NULL,
  "archived_at" timestamp with time zone,
  "created_at" timestamp DEFAULT now() NOT NULL,
  "updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "crm_pipelines_company_id_idx" ON "crm_pipelines" USING btree ("company_id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "crm_pipeline_stages" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "company_id" uuid NOT NULL REFERENCES "companies"("id") ON DELETE cascade,
  "pipeline_id" uuid NOT NULL REFERENCES "crm_pipelines"("id") ON DELETE cascade,
  "name" varchar(80) NOT NULL,
  "kind" "crm_stage_kind" DEFAULT 'open' NOT NULL,
  "position" integer DEFAULT 0 NOT NULL,
  "probability_percent" smallint DEFAULT 20 NOT NULL,
  "rotting_days" integer,
  "color_token" varchar(32) DEFAULT 'sky' NOT NULL,
  "archived_at" timestamp with time zone,
  "created_at" timestamp DEFAULT now() NOT NULL,
  "updated_at" timestamp DEFAULT now() NOT NULL,
  CONSTRAINT "crm_pipeline_stages_probability_check" CHECK ("probability_percent" >= 0 AND "probability_percent" <= 100),
  CONSTRAINT "crm_pipeline_stages_rotting_days_check" CHECK ("rotting_days" IS NULL OR "rotting_days" >= 1)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "crm_pipeline_stages_company_id_idx" ON "crm_pipeline_stages" USING btree ("company_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "crm_pipeline_stages_pipeline_pos_idx" ON "crm_pipeline_stages" USING btree ("pipeline_id", "position");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "crm_loss_reasons" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "company_id" uuid NOT NULL REFERENCES "companies"("id") ON DELETE cascade,
  "name" varchar(100) NOT NULL,
  "position" integer DEFAULT 0 NOT NULL,
  "is_active" boolean DEFAULT true NOT NULL,
  "created_at" timestamp DEFAULT now() NOT NULL,
  "updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "crm_loss_reasons_company_id_idx" ON "crm_loss_reasons" USING btree ("company_id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "crm_accounts" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "company_id" uuid NOT NULL REFERENCES "companies"("id") ON DELETE cascade,
  "owner_user_id" text REFERENCES "user"("id") ON DELETE set null,
  "client_id" uuid REFERENCES "clients"("id") ON DELETE set null,
  "name" text NOT NULL,
  "trade_name" text,
  "person_type" "person_type",
  "normalized_document" varchar(20),
  "origin" varchar(48) DEFAULT 'manual' NOT NULL,
  "segment" varchar(80),
  "phone" text,
  "email" text,
  "website" text,
  "notes" text,
  "archived_at" timestamp with time zone,
  "created_at" timestamp DEFAULT now() NOT NULL,
  "updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "crm_accounts_company_id_idx" ON "crm_accounts" USING btree ("company_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "crm_accounts_company_owner_idx" ON "crm_accounts" USING btree ("company_id", "owner_user_id");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "crm_accounts_company_client_uidx" ON "crm_accounts" USING btree ("company_id", "client_id") WHERE ("client_id" IS NOT NULL);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "crm_accounts_company_document_uidx" ON "crm_accounts" USING btree ("company_id", "normalized_document") WHERE ("normalized_document" IS NOT NULL AND "archived_at" IS NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "crm_contacts" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "company_id" uuid NOT NULL REFERENCES "companies"("id") ON DELETE cascade,
  "account_id" uuid NOT NULL REFERENCES "crm_accounts"("id") ON DELETE cascade,
  "name" text NOT NULL,
  "role_title" varchar(100),
  "phone" text,
  "whatsapp_normalized" varchar(24),
  "email" text,
  "is_primary" boolean DEFAULT false NOT NULL,
  "notes" text,
  "archived_at" timestamp with time zone,
  "created_at" timestamp DEFAULT now() NOT NULL,
  "updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "crm_contacts_company_id_idx" ON "crm_contacts" USING btree ("company_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "crm_contacts_account_id_idx" ON "crm_contacts" USING btree ("account_id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "crm_locations" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "company_id" uuid NOT NULL REFERENCES "companies"("id") ON DELETE cascade,
  "account_id" uuid NOT NULL REFERENCES "crm_accounts"("id") ON DELETE cascade,
  "label" varchar(80) DEFAULT 'Visita' NOT NULL,
  "street" text,
  "number" text,
  "complement" text,
  "neighborhood" text,
  "city" text,
  "state" varchar(4),
  "postal_code" varchar(16),
  "cod_municipio_ibge" varchar(16),
  "latitude" double precision,
  "longitude" double precision,
  "geocode_status" "crm_geocode_status" DEFAULT 'pending' NOT NULL,
  "is_primary" boolean DEFAULT true NOT NULL,
  "created_at" timestamp DEFAULT now() NOT NULL,
  "updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "crm_locations_company_id_idx" ON "crm_locations" USING btree ("company_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "crm_locations_account_id_idx" ON "crm_locations" USING btree ("account_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "crm_locations_company_coords_idx" ON "crm_locations" USING btree ("company_id", "latitude", "longitude");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "crm_opportunities" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "company_id" uuid NOT NULL REFERENCES "companies"("id") ON DELETE cascade,
  "pipeline_id" uuid NOT NULL REFERENCES "crm_pipelines"("id") ON DELETE restrict,
  "stage_id" uuid NOT NULL REFERENCES "crm_pipeline_stages"("id") ON DELETE restrict,
  "account_id" uuid NOT NULL REFERENCES "crm_accounts"("id") ON DELETE cascade,
  "owner_user_id" text REFERENCES "user"("id") ON DELETE set null,
  "title" varchar(180) NOT NULL,
  "sale_type" "crm_sale_type" DEFAULT 'product' NOT NULL,
  "status" "crm_opportunity_status" DEFAULT 'open' NOT NULL,
  "is_inbox_lead" boolean DEFAULT false NOT NULL,
  "estimated_one_time_amount" numeric(12, 2),
  "estimated_mrr_amount" numeric(12, 2),
  "expected_close_date" date,
  "origin" varchar(48) DEFAULT 'manual' NOT NULL,
  "notes" text,
  "conversion_status" "crm_conversion_status" DEFAULT 'none' NOT NULL,
  "conversion_pending_reason" text,
  "loss_reason_id" uuid REFERENCES "crm_loss_reasons"("id") ON DELETE set null,
  "loss_notes" text,
  "win_idempotency_key" varchar(120),
  "version" integer DEFAULT 1 NOT NULL,
  "stage_entered_at" timestamp with time zone DEFAULT now() NOT NULL,
  "first_contact_at" timestamp with time zone,
  "won_at" timestamp with time zone,
  "lost_at" timestamp with time zone,
  "archived_at" timestamp with time zone,
  "created_by_user_id" text REFERENCES "user"("id") ON DELETE set null,
  "created_at" timestamp DEFAULT now() NOT NULL,
  "updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "crm_opportunities_company_id_idx" ON "crm_opportunities" USING btree ("company_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "crm_opportunities_company_stage_idx" ON "crm_opportunities" USING btree ("company_id", "status", "stage_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "crm_opportunities_company_owner_idx" ON "crm_opportunities" USING btree ("company_id", "owner_user_id", "status");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "crm_opportunities_account_id_idx" ON "crm_opportunities" USING btree ("account_id");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "crm_opportunities_company_win_idempotency_uidx" ON "crm_opportunities" USING btree ("company_id", "win_idempotency_key") WHERE ("win_idempotency_key" IS NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "crm_activities" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "company_id" uuid NOT NULL REFERENCES "companies"("id") ON DELETE cascade,
  "account_id" uuid NOT NULL REFERENCES "crm_accounts"("id") ON DELETE cascade,
  "opportunity_id" uuid REFERENCES "crm_opportunities"("id") ON DELETE cascade,
  "owner_user_id" text REFERENCES "user"("id") ON DELETE set null,
  "type" "crm_activity_type" DEFAULT 'task' NOT NULL,
  "status" "crm_activity_status" DEFAULT 'pending' NOT NULL,
  "title" varchar(180) NOT NULL,
  "due_at" timestamp with time zone,
  "completed_at" timestamp with time zone,
  "outcome" varchar(48),
  "notes" text,
  "ai_voice_transcript" text,
  "created_by_user_id" text REFERENCES "user"("id") ON DELETE set null,
  "created_at" timestamp DEFAULT now() NOT NULL,
  "updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "crm_activities_company_id_idx" ON "crm_activities" USING btree ("company_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "crm_activities_owner_status_due_idx" ON "crm_activities" USING btree ("company_id", "owner_user_id", "status", "due_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "crm_activities_opportunity_status_idx" ON "crm_activities" USING btree ("company_id", "opportunity_id", "status", "due_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "crm_activities_account_created_idx" ON "crm_activities" USING btree ("account_id", "created_at");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "crm_events" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "company_id" uuid NOT NULL REFERENCES "companies"("id") ON DELETE cascade,
  "account_id" uuid REFERENCES "crm_accounts"("id") ON DELETE cascade,
  "opportunity_id" uuid REFERENCES "crm_opportunities"("id") ON DELETE cascade,
  "actor_user_id" text REFERENCES "user"("id") ON DELETE set null,
  "actor_label" varchar(140),
  "event_type" varchar(64) NOT NULL,
  "idempotency_key" varchar(120),
  "summary" text NOT NULL,
  "metadata" jsonb,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "crm_events_company_id_idx" ON "crm_events" USING btree ("company_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "crm_events_opportunity_created_idx" ON "crm_events" USING btree ("company_id", "opportunity_id", "created_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "crm_events_account_created_idx" ON "crm_events" USING btree ("company_id", "account_id", "created_at");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "crm_events_company_idempotency_uidx" ON "crm_events" USING btree ("company_id", "idempotency_key") WHERE ("idempotency_key" IS NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "crm_proposals" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "company_id" uuid NOT NULL REFERENCES "companies"("id") ON DELETE cascade,
  "opportunity_id" uuid NOT NULL REFERENCES "crm_opportunities"("id") ON DELETE cascade,
  "proposal_number" integer NOT NULL,
  "version_number" integer DEFAULT 1 NOT NULL,
  "code" varchar(32) NOT NULL,
  "title" varchar(180) NOT NULL,
  "status" "crm_proposal_status" DEFAULT 'draft' NOT NULL,
  "public_token" varchar(64) NOT NULL,
  "valid_until" date,
  "one_time_subtotal" numeric(12, 2) DEFAULT '0.00' NOT NULL,
  "mrr_subtotal" numeric(12, 2) DEFAULT '0.00' NOT NULL,
  "discount_amount" numeric(12, 2) DEFAULT '0.00' NOT NULL,
  "total_one_time_amount" numeric(12, 2) DEFAULT '0.00' NOT NULL,
  "total_mrr_amount" numeric(12, 2) DEFAULT '0.00' NOT NULL,
  "payment_method" varchar(24) DEFAULT 'boleto' NOT NULL,
  "installments_count" integer DEFAULT 1 NOT NULL,
  "payment_terms" text,
  "notes" text,
  "sent_at" timestamp with time zone,
  "first_viewed_at" timestamp with time zone,
  "last_viewed_at" timestamp with time zone,
  "view_count" integer DEFAULT 0 NOT NULL,
  "accepted_at" timestamp with time zone,
  "accepted_by_name" varchar(140),
  "accepted_by_document" varchar(24),
  "accepted_by_ip" varchar(64),
  "rejected_at" timestamp with time zone,
  "rejection_reason" text,
  "created_by_user_id" text REFERENCES "user"("id") ON DELETE set null,
  "created_at" timestamp DEFAULT now() NOT NULL,
  "updated_at" timestamp DEFAULT now() NOT NULL,
  CONSTRAINT "crm_proposals_installments_check" CHECK ("installments_count" >= 1)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "crm_proposals_company_id_idx" ON "crm_proposals" USING btree ("company_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "crm_proposals_opportunity_id_idx" ON "crm_proposals" USING btree ("opportunity_id");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "crm_proposals_company_code_uidx" ON "crm_proposals" USING btree ("company_id", "code");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "crm_proposals_public_token_uidx" ON "crm_proposals" USING btree ("public_token");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "crm_proposal_items" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "company_id" uuid NOT NULL REFERENCES "companies"("id") ON DELETE cascade,
  "proposal_id" uuid NOT NULL REFERENCES "crm_proposals"("id") ON DELETE cascade,
  "line_number" integer NOT NULL,
  "item_kind" "crm_proposal_item_kind" DEFAULT 'product' NOT NULL,
  "billing_kind" "crm_proposal_billing_kind" DEFAULT 'one_time' NOT NULL,
  "product_id" uuid REFERENCES "products"("id") ON DELETE set null,
  "service_catalog_id" uuid REFERENCES "service_catalog"("id") ON DELETE set null,
  "sku_or_code" varchar(64),
  "description" varchar(180) NOT NULL,
  "unit" varchar(16) DEFAULT 'UN' NOT NULL,
  "quantity" numeric(15, 4) NOT NULL,
  "unit_price" numeric(15, 4) NOT NULL,
  "discount" numeric(12, 2) DEFAULT '0.00' NOT NULL,
  "total_price" numeric(12, 2) NOT NULL,
  "billing_cycle" varchar(16),
  "created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "crm_proposal_items_company_id_idx" ON "crm_proposal_items" USING btree ("company_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "crm_proposal_items_proposal_id_idx" ON "crm_proposal_items" USING btree ("proposal_id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "crm_opportunity_links" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "company_id" uuid NOT NULL REFERENCES "companies"("id") ON DELETE cascade,
  "opportunity_id" uuid NOT NULL REFERENCES "crm_opportunities"("id") ON DELETE cascade,
  "target_type" "crm_opportunity_link_target" NOT NULL,
  "target_id" uuid NOT NULL,
  "proposal_id" uuid REFERENCES "crm_proposals"("id") ON DELETE set null,
  "created_by_user_id" text REFERENCES "user"("id") ON DELETE set null,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "crm_opportunity_links_company_id_idx" ON "crm_opportunity_links" USING btree ("company_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "crm_opportunity_links_opportunity_id_idx" ON "crm_opportunity_links" USING btree ("opportunity_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "crm_opportunity_links_target_idx" ON "crm_opportunity_links" USING btree ("company_id", "target_type", "target_id");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "crm_opportunity_links_unique_uidx" ON "crm_opportunity_links" USING btree ("company_id", "opportunity_id", "target_type", "target_id");
