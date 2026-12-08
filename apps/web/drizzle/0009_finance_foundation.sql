CREATE TABLE IF NOT EXISTS "financial_categories" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"parent_id" uuid,
	"code" varchar(32),
	"name" text NOT NULL,
	"type" varchar(16) NOT NULL,
	"dre_group" varchar(32) DEFAULT 'operating_expense' NOT NULL,
	"system_role" varchar(32),
	"status" varchar(24) DEFAULT 'active' NOT NULL,
	"archived_at" timestamp with time zone,
	"created_by_user_id" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "financial_categories_company_id_id_unique" UNIQUE("company_id","id"),
	CONSTRAINT "financial_categories_type_check" CHECK ("financial_categories"."type" IN ('income', 'expense')),
	CONSTRAINT "financial_categories_dre_group_check" CHECK ("financial_categories"."dre_group" IN ('gross_revenue', 'deductions', 'direct_cost', 'operating_expense', 'financial_result', 'taxes', 'distribution')),
	CONSTRAINT "financial_categories_system_role_check" CHECK ("financial_categories"."system_role" IS NULL OR "financial_categories"."system_role" IN ('default_service_revenue', 'default_interest_income', 'default_bank_fee', 'default_tax_expense')),
	CONSTRAINT "financial_categories_status_check" CHECK ("financial_categories"."status" IN ('active', 'archived'))
);--> statement-breakpoint

DO $$ BEGIN
 ALTER TABLE "financial_categories" ADD CONSTRAINT "financial_categories_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint

DO $$ BEGIN
 ALTER TABLE "financial_categories" ADD CONSTRAINT "financial_categories_parent_id_financial_categories_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."financial_categories"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint

DO $$ BEGIN
 ALTER TABLE "financial_categories" ADD CONSTRAINT "financial_categories_created_by_user_id_user_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint

CREATE UNIQUE INDEX IF NOT EXISTS "financial_categories_company_system_role_uidx" ON "financial_categories" USING btree ("company_id","system_role") WHERE "financial_categories"."system_role" IS NOT NULL AND "financial_categories"."archived_at" IS NULL;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "financial_categories_company_type_idx" ON "financial_categories" USING btree ("company_id","type","status");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "financial_categories_parent_idx" ON "financial_categories" USING btree ("parent_id");--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "cost_centers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"code" varchar(32),
	"name" text NOT NULL,
	"status" varchar(24) DEFAULT 'active' NOT NULL,
	"archived_at" timestamp with time zone,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "cost_centers_company_id_id_unique" UNIQUE("company_id","id"),
	CONSTRAINT "cost_centers_status_check" CHECK ("cost_centers"."status" IN ('active', 'archived'))
);--> statement-breakpoint

DO $$ BEGIN
 ALTER TABLE "cost_centers" ADD CONSTRAINT "cost_centers_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint

CREATE INDEX IF NOT EXISTS "cost_centers_company_status_idx" ON "cost_centers" USING btree ("company_id","status");--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "suppliers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"name" text NOT NULL,
	"legal_name" text,
	"person_type" varchar(16) DEFAULT 'organization' NOT NULL,
	"document" varchar(32),
	"email" varchar(255),
	"phone" varchar(32),
	"default_category_id" uuid,
	"pix_key" text,
	"bank_info" jsonb,
	"notes" text,
	"status" varchar(24) DEFAULT 'active' NOT NULL,
	"archived_at" timestamp with time zone,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "suppliers_company_id_id_unique" UNIQUE("company_id","id"),
	CONSTRAINT "suppliers_person_type_check" CHECK ("suppliers"."person_type" IN ('individual', 'organization')),
	CONSTRAINT "suppliers_status_check" CHECK ("suppliers"."status" IN ('active', 'archived'))
);--> statement-breakpoint

DO $$ BEGIN
 ALTER TABLE "suppliers" ADD CONSTRAINT "suppliers_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint

DO $$ BEGIN
 ALTER TABLE "suppliers" ADD CONSTRAINT "suppliers_default_category_scope_fk" FOREIGN KEY ("company_id","default_category_id") REFERENCES "public"."financial_categories"("company_id","id") ON DELETE restrict ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint

CREATE INDEX IF NOT EXISTS "suppliers_company_status_idx" ON "suppliers" USING btree ("company_id","status");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "suppliers_company_document_idx" ON "suppliers" USING btree ("company_id","document");--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "bank_accounts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"name" text NOT NULL,
	"account_type" varchar(24) DEFAULT 'checking' NOT NULL,
	"bank_code" varchar(16),
	"bank_name" text,
	"agency" varchar(16),
	"agency_digit" varchar(4),
	"account_number" varchar(32),
	"account_digit" varchar(4),
	"late_fee_percent" numeric(5, 2),
	"daily_interest_percent" numeric(5, 4),
	"payment_instructions" text,
	"currency" varchar(3) DEFAULT 'BRL' NOT NULL,
	"is_default" boolean DEFAULT false NOT NULL,
	"status" varchar(24) DEFAULT 'active' NOT NULL,
	"inter_client_id" text,
	"inter_client_secret_ciphertext" text,
	"inter_cert_file_key" text,
	"inter_cert_filename" text,
	"inter_key_file_key" text,
	"inter_credentials_uploaded_at" timestamp with time zone,
	"inter_webhook_token" varchar(128),
	"inter_webhook_registered_at" timestamp with time zone,
	"inter_base_url" text,
	"inter_oauth_scopes" text,
	"inter_access_token_ciphertext" text,
	"inter_access_token_expires_at" timestamp with time zone,
	"inter_last_sync_at" timestamp with time zone,
	"inter_last_balance" numeric(14, 2),
	"inter_last_balance_at" timestamp with time zone,
	"archived_at" timestamp with time zone,
	"created_by_user_id" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "bank_accounts_company_id_id_unique" UNIQUE("company_id","id"),
	CONSTRAINT "bank_accounts_type_check" CHECK ("bank_accounts"."account_type" IN ('checking', 'savings', 'cash', 'investment')),
	CONSTRAINT "bank_accounts_status_check" CHECK ("bank_accounts"."status" IN ('active', 'inactive', 'archived'))
);--> statement-breakpoint

DO $$ BEGIN
 ALTER TABLE "bank_accounts" ADD CONSTRAINT "bank_accounts_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint

DO $$ BEGIN
 ALTER TABLE "bank_accounts" ADD CONSTRAINT "bank_accounts_created_by_user_id_user_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint

CREATE UNIQUE INDEX IF NOT EXISTS "bank_accounts_inter_webhook_token_uidx" ON "bank_accounts" USING btree ("inter_webhook_token") WHERE "bank_accounts"."inter_webhook_token" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "bank_accounts_company_default_uidx" ON "bank_accounts" USING btree ("company_id") WHERE "bank_accounts"."is_default" = true AND "bank_accounts"."status" = 'active' AND "bank_accounts"."archived_at" IS NULL;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "bank_accounts_company_status_idx" ON "bank_accounts" USING btree ("company_id","status");--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "company_finance_settings" (
	"company_id" uuid PRIMARY KEY NOT NULL,
	"billing_bcc_emails" text[] DEFAULT ARRAY[]::text[] NOT NULL,
	"billing_reply_to" varchar(255),
	"dunning_enabled" boolean DEFAULT false NOT NULL,
	"dunning_days_before" integer[] DEFAULT ARRAY[3]::integer[] NOT NULL,
	"dunning_days_after" integer[] DEFAULT ARRAY[3, 7, 15]::integer[] NOT NULL,
	"auto_send_on_batch_billing" boolean DEFAULT false NOT NULL,
	"default_revenue_category_id" uuid,
	"default_interest_category_id" uuid,
	"default_bank_fee_category_id" uuid,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);--> statement-breakpoint

DO $$ BEGIN
 ALTER TABLE "company_finance_settings" ADD CONSTRAINT "company_finance_settings_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint

DO $$ BEGIN
 ALTER TABLE "company_finance_settings" ADD CONSTRAINT "company_finance_settings_revenue_cat_fk" FOREIGN KEY ("company_id","default_revenue_category_id") REFERENCES "public"."financial_categories"("company_id","id") ON DELETE restrict ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint

DO $$ BEGIN
 ALTER TABLE "company_finance_settings" ADD CONSTRAINT "company_finance_settings_interest_cat_fk" FOREIGN KEY ("company_id","default_interest_category_id") REFERENCES "public"."financial_categories"("company_id","id") ON DELETE restrict ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint

DO $$ BEGIN
 ALTER TABLE "company_finance_settings" ADD CONSTRAINT "company_finance_settings_bank_fee_cat_fk" FOREIGN KEY ("company_id","default_bank_fee_category_id") REFERENCES "public"."financial_categories"("company_id","id") ON DELETE restrict ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint

ALTER TABLE "companies" ADD COLUMN IF NOT EXISTS "legal_name" text;--> statement-breakpoint
ALTER TABLE "companies" ADD COLUMN IF NOT EXISTS "document" varchar(32);--> statement-breakpoint
ALTER TABLE "companies" ADD COLUMN IF NOT EXISTS "email" varchar(255);--> statement-breakpoint
ALTER TABLE "companies" ADD COLUMN IF NOT EXISTS "phone" varchar(32);--> statement-breakpoint
ALTER TABLE "companies" ADD COLUMN IF NOT EXISTS "logo_url" text;--> statement-breakpoint

ALTER TABLE "clients" ADD COLUMN IF NOT EXISTS "financial_email" varchar(255);--> statement-breakpoint
ALTER TABLE "clients" ADD COLUMN IF NOT EXISTS "billing_emails" text[] DEFAULT ARRAY[]::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "clients" ADD COLUMN IF NOT EXISTS "batch_billing_enabled" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "clients" ADD COLUMN IF NOT EXISTS "default_payment_method" varchar(24);--> statement-breakpoint
ALTER TABLE "clients" ADD COLUMN IF NOT EXISTS "default_issuer_id" uuid;--> statement-breakpoint
ALTER TABLE "clients" ADD COLUMN IF NOT EXISTS "default_bank_account_id" uuid;--> statement-breakpoint
ALTER TABLE "clients" ADD COLUMN IF NOT EXISTS "archived_at" timestamp with time zone;--> statement-breakpoint

DO $$ BEGIN
 ALTER TABLE "clients" ADD CONSTRAINT "clients_default_issuer_id_issuers_id_fk" FOREIGN KEY ("default_issuer_id") REFERENCES "public"."issuers"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint

DO $$ BEGIN
 ALTER TABLE "clients" ADD CONSTRAINT "clients_default_bank_account_id_bank_accounts_id_fk" FOREIGN KEY ("default_bank_account_id") REFERENCES "public"."bank_accounts"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint

DO $$ BEGIN
 ALTER TABLE "clients" ADD CONSTRAINT "clients_default_payment_method_check" CHECK ("clients"."default_payment_method" IS NULL OR "clients"."default_payment_method" IN ('pix', 'boleto', 'transfer', 'cash', 'credit_card', 'debit_card', 'other'));
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint

ALTER TABLE "issuers" ADD COLUMN IF NOT EXISTS "default_bank_account_id" uuid;--> statement-breakpoint

DO $$ BEGIN
 ALTER TABLE "issuers" ADD CONSTRAINT "issuers_default_bank_account_id_bank_accounts_id_fk" FOREIGN KEY ("default_bank_account_id") REFERENCES "public"."bank_accounts"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint

ALTER TABLE "issuer_service_profiles" ADD COLUMN IF NOT EXISTS "default_description" text;--> statement-breakpoint
ALTER TABLE "issuer_service_profiles" ADD COLUMN IF NOT EXISTS "default_category_id" uuid;--> statement-breakpoint

DO $$ BEGIN
 ALTER TABLE "issuer_service_profiles" ADD CONSTRAINT "issuer_service_profiles_default_category_id_financial_categories_id_fk" FOREIGN KEY ("default_category_id") REFERENCES "public"."financial_categories"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
