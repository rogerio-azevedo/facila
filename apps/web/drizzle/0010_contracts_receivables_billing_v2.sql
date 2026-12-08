ALTER TYPE "public"."contract_status" ADD VALUE IF NOT EXISTS 'ended';--> statement-breakpoint
ALTER TYPE "public"."readjustment_index" ADD VALUE IF NOT EXISTS 'FIXED';--> statement-breakpoint
ALTER TYPE "public"."account_receivable_status" ADD VALUE IF NOT EXISTS 'partially_paid';--> statement-breakpoint
ALTER TYPE "public"."billing_run_status" ADD VALUE IF NOT EXISTS 'processing';--> statement-breakpoint
ALTER TYPE "public"."billing_run_status" ADD VALUE IF NOT EXISTS 'failed';--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "contract_readjustments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"contract_id" uuid NOT NULL,
	"previous_amount" numeric(12, 2) NOT NULL,
	"new_amount" numeric(12, 2) NOT NULL,
	"percent_applied" numeric(7, 4) NOT NULL,
	"index_used" "readjustment_index" NOT NULL,
	"effective_date" date NOT NULL,
	"notes" text,
	"applied_by_user_id" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);--> statement-breakpoint

DO $$ BEGIN
 ALTER TABLE "contract_readjustments" ADD CONSTRAINT "contract_readjustments_company_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint

DO $$ BEGIN
 ALTER TABLE "contract_readjustments" ADD CONSTRAINT "contract_readjustments_contract_fk" FOREIGN KEY ("contract_id") REFERENCES "public"."contracts"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint

DO $$ BEGIN
 ALTER TABLE "contract_readjustments" ADD CONSTRAINT "contract_readjustments_applied_by_fk" FOREIGN KEY ("applied_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint

CREATE INDEX IF NOT EXISTS "contract_readjustments_company_id_idx" ON "contract_readjustments" USING btree ("company_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "contract_readjustments_contract_effective_idx" ON "contract_readjustments" USING btree ("contract_id","effective_date");--> statement-breakpoint

ALTER TABLE "contracts" ADD COLUMN IF NOT EXISTS "billing_cycle" varchar(16) DEFAULT 'monthly' NOT NULL;--> statement-breakpoint
ALTER TABLE "contracts" ADD COLUMN IF NOT EXISTS "auto_renew" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "contracts" ADD COLUMN IF NOT EXISTS "last_readjusted_at" date;--> statement-breakpoint
ALTER TABLE "contracts" ADD COLUMN IF NOT EXISTS "payment_method" varchar(24) DEFAULT 'boleto' NOT NULL;--> statement-breakpoint
ALTER TABLE "contracts" ADD COLUMN IF NOT EXISTS "auto_emit_nfse" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "contracts" ADD COLUMN IF NOT EXISTS "auto_emit_boleto" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "contracts" ADD COLUMN IF NOT EXISTS "bank_account_id" uuid;--> statement-breakpoint
ALTER TABLE "contracts" ADD COLUMN IF NOT EXISTS "category_id" uuid;--> statement-breakpoint
ALTER TABLE "contracts" ADD COLUMN IF NOT EXISTS "cost_center_id" uuid;--> statement-breakpoint
ALTER TABLE "contracts" ADD COLUMN IF NOT EXISTS "archived_at" timestamp with time zone;--> statement-breakpoint

DO $$ BEGIN
 ALTER TABLE "contracts" ADD CONSTRAINT "contracts_bank_account_id_fk" FOREIGN KEY ("bank_account_id") REFERENCES "public"."bank_accounts"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint

DO $$ BEGIN
 ALTER TABLE "contracts" ADD CONSTRAINT "contracts_category_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."financial_categories"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint

DO $$ BEGIN
 ALTER TABLE "contracts" ADD CONSTRAINT "contracts_cost_center_id_fk" FOREIGN KEY ("cost_center_id") REFERENCES "public"."cost_centers"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint

DO $$ BEGIN
 ALTER TABLE "contracts" ADD CONSTRAINT "contracts_billing_cycle_check" CHECK ("contracts"."billing_cycle" IN ('monthly', 'quarterly', 'semiannual', 'annual', 'one_time'));
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint

DO $$ BEGIN
 ALTER TABLE "contracts" ADD CONSTRAINT "contracts_payment_method_check" CHECK ("contracts"."payment_method" IN ('pix', 'boleto', 'transfer', 'cash', 'credit_card', 'debit_card', 'other'));
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint

ALTER TABLE "accounts_receivable" ADD COLUMN IF NOT EXISTS "bank_account_id" uuid;--> statement-breakpoint
ALTER TABLE "accounts_receivable" ADD COLUMN IF NOT EXISTS "category_id" uuid;--> statement-breakpoint
ALTER TABLE "accounts_receivable" ADD COLUMN IF NOT EXISTS "cost_center_id" uuid;--> statement-breakpoint
ALTER TABLE "accounts_receivable" ADD COLUMN IF NOT EXISTS "origin" varchar(24) DEFAULT 'manual' NOT NULL;--> statement-breakpoint
ALTER TABLE "accounts_receivable" ADD COLUMN IF NOT EXISTS "installment_number" integer;--> statement-breakpoint
ALTER TABLE "accounts_receivable" ADD COLUMN IF NOT EXISTS "installment_total" integer;--> statement-breakpoint
ALTER TABLE "accounts_receivable" ADD COLUMN IF NOT EXISTS "paid_amount" numeric(12, 2);--> statement-breakpoint
ALTER TABLE "accounts_receivable" ADD COLUMN IF NOT EXISTS "interest_amount" numeric(12, 2) DEFAULT '0.00' NOT NULL;--> statement-breakpoint
ALTER TABLE "accounts_receivable" ADD COLUMN IF NOT EXISTS "fine_amount" numeric(12, 2) DEFAULT '0.00' NOT NULL;--> statement-breakpoint
ALTER TABLE "accounts_receivable" ADD COLUMN IF NOT EXISTS "discount_amount" numeric(12, 2) DEFAULT '0.00' NOT NULL;--> statement-breakpoint
ALTER TABLE "accounts_receivable" ADD COLUMN IF NOT EXISTS "nfse_rejection_reason" text;--> statement-breakpoint
ALTER TABLE "accounts_receivable" ADD COLUMN IF NOT EXISTS "nosso_numero" varchar(64);--> statement-breakpoint
ALTER TABLE "accounts_receivable" ADD COLUMN IF NOT EXISTS "boleto_provider" varchar(24);--> statement-breakpoint
ALTER TABLE "accounts_receivable" ADD COLUMN IF NOT EXISTS "boleto_external_id" varchar(128);--> statement-breakpoint
ALTER TABLE "accounts_receivable" ADD COLUMN IF NOT EXISTS "linha_digitavel" varchar(128);--> statement-breakpoint
ALTER TABLE "accounts_receivable" ADD COLUMN IF NOT EXISTS "codigo_barras" varchar(128);--> statement-breakpoint
ALTER TABLE "accounts_receivable" ADD COLUMN IF NOT EXISTS "pix_copy_paste" text;--> statement-breakpoint
ALTER TABLE "accounts_receivable" ADD COLUMN IF NOT EXISTS "pix_txid" varchar(128);--> statement-breakpoint
ALTER TABLE "accounts_receivable" ADD COLUMN IF NOT EXISTS "boleto_pdf_key" text;--> statement-breakpoint
ALTER TABLE "accounts_receivable" ADD COLUMN IF NOT EXISTS "boleto_filename" text;--> statement-breakpoint
ALTER TABLE "accounts_receivable" ADD COLUMN IF NOT EXISTS "boleto_generated_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "accounts_receivable" ADD COLUMN IF NOT EXISTS "public_payment_token" varchar(64);--> statement-breakpoint
ALTER TABLE "accounts_receivable" ADD COLUMN IF NOT EXISTS "billing_documents_sent_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "accounts_receivable" ADD COLUMN IF NOT EXISTS "archived_at" timestamp with time zone;--> statement-breakpoint

UPDATE "accounts_receivable"
SET "origin" = 'batch_billing'
WHERE "billing_run_id" IS NOT NULL AND "origin" = 'manual';--> statement-breakpoint

UPDATE "accounts_receivable"
SET "paid_amount" = "amount"
WHERE "status" = 'paid' AND "paid_amount" IS NULL;--> statement-breakpoint

UPDATE "accounts_receivable"
SET "public_payment_token" = substr(replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''), 1, 48)
WHERE "public_payment_token" IS NULL;--> statement-breakpoint

DO $$ BEGIN
 ALTER TABLE "accounts_receivable" ADD CONSTRAINT "ar_bank_account_id_fk" FOREIGN KEY ("bank_account_id") REFERENCES "public"."bank_accounts"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint

DO $$ BEGIN
 ALTER TABLE "accounts_receivable" ADD CONSTRAINT "ar_category_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."financial_categories"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint

DO $$ BEGIN
 ALTER TABLE "accounts_receivable" ADD CONSTRAINT "ar_cost_center_id_fk" FOREIGN KEY ("cost_center_id") REFERENCES "public"."cost_centers"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint

DO $$ BEGIN
 ALTER TABLE "accounts_receivable" ADD CONSTRAINT "ar_origin_check" CHECK ("accounts_receivable"."origin" IN ('batch_billing', 'manual'));
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint

DO $$ BEGIN
 ALTER TABLE "accounts_receivable" ADD CONSTRAINT "ar_boleto_provider_check" CHECK ("accounts_receivable"."boleto_provider" IS NULL OR "accounts_receivable"."boleto_provider" IN ('inter', 'manual'));
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint

DROP INDEX IF EXISTS "accounts_receivable_contract_competence_uidx";--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "accounts_receivable_contract_competence_uidx" ON "accounts_receivable" USING btree ("contract_id","competence_date") WHERE "accounts_receivable"."contract_id" IS NOT NULL AND "accounts_receivable"."origin" = 'batch_billing' AND "accounts_receivable"."status" <> 'canceled' AND "accounts_receivable"."archived_at" IS NULL;--> statement-breakpoint

CREATE INDEX IF NOT EXISTS "accounts_receivable_bank_account_id_idx" ON "accounts_receivable" USING btree ("bank_account_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "accounts_receivable_company_due_status_idx" ON "accounts_receivable" USING btree ("company_id","status","due_date");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "accounts_receivable_public_payment_token_uidx" ON "accounts_receivable" USING btree ("public_payment_token") WHERE "accounts_receivable"."public_payment_token" IS NOT NULL;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "accounts_receivable_boleto_external_id_idx" ON "accounts_receivable" USING btree ("boleto_external_id") WHERE "accounts_receivable"."boleto_external_id" IS NOT NULL;--> statement-breakpoint

ALTER TABLE "billing_runs" ADD COLUMN IF NOT EXISTS "notes" text;--> statement-breakpoint
ALTER TABLE "billing_runs" ADD COLUMN IF NOT EXISTS "updated_at" timestamp DEFAULT now() NOT NULL;--> statement-breakpoint

ALTER TABLE "billing_run_items" ADD COLUMN IF NOT EXISTS "company_id" uuid;--> statement-breakpoint
ALTER TABLE "billing_run_items" ADD COLUMN IF NOT EXISTS "created_at" timestamp DEFAULT now() NOT NULL;--> statement-breakpoint

UPDATE "billing_run_items" bri
SET "company_id" = br."company_id"
FROM "billing_runs" br
WHERE bri."billing_run_id" = br."id" AND bri."company_id" IS NULL;--> statement-breakpoint

ALTER TABLE "billing_run_items" ALTER COLUMN "company_id" SET NOT NULL;--> statement-breakpoint

DO $$ BEGIN
 ALTER TABLE "billing_run_items" ADD CONSTRAINT "billing_run_items_company_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint

CREATE INDEX IF NOT EXISTS "billing_run_items_company_id_idx" ON "billing_run_items" USING btree ("company_id");
