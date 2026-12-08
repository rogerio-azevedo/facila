ALTER TABLE "service_invoices" ADD COLUMN IF NOT EXISTS "dps_id" text;
--> statement-breakpoint
ALTER TABLE "service_invoices" ALTER COLUMN "issuer_service_profile_id" DROP NOT NULL;
--> statement-breakpoint
UPDATE "service_invoices"
SET "issuer_service_profile_id" = NULL
WHERE "issuer_service_profile_id" IS NOT NULL
  AND NOT EXISTS (
    SELECT 1
    FROM "issuer_service_profiles" p
    WHERE p."id" = "service_invoices"."issuer_service_profile_id"
  );
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "service_invoices"
    ADD CONSTRAINT "service_invoices_company_id_companies_id_fk"
    FOREIGN KEY ("company_id")
    REFERENCES "public"."companies"("id")
    ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "service_invoices"
    ADD CONSTRAINT "service_invoices_account_receivable_id_accounts_receivable_id_fk"
    FOREIGN KEY ("account_receivable_id")
    REFERENCES "public"."accounts_receivable"("id")
    ON DELETE restrict ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "service_invoices"
    ADD CONSTRAINT "service_invoices_issuer_service_profile_id_issuer_service_profiles_id_fk"
    FOREIGN KEY ("issuer_service_profile_id")
    REFERENCES "public"."issuer_service_profiles"("id")
    ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "service_invoices_dps_id_idx"
  ON "service_invoices" USING btree ("dps_id");
--> statement-breakpoint
ALTER TABLE "nfse_retry_entries" ADD COLUMN IF NOT EXISTS "company_id" uuid;
--> statement-breakpoint
ALTER TABLE "nfse_retry_entries" ADD COLUMN IF NOT EXISTS "issuer_id" uuid;
--> statement-breakpoint
ALTER TABLE "nfse_retry_entries" ADD COLUMN IF NOT EXISTS "service_invoice_id" uuid;
--> statement-breakpoint
ALTER TABLE "nfse_retry_entries" ADD COLUMN IF NOT EXISTS "environment" "service_invoice_environment" DEFAULT 'homologacao' NOT NULL;
--> statement-breakpoint
DELETE FROM "nfse_retry_entries"
WHERE "company_id" IS NULL OR "issuer_id" IS NULL;
--> statement-breakpoint
ALTER TABLE "nfse_retry_entries" ALTER COLUMN "company_id" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "nfse_retry_entries" ALTER COLUMN "issuer_id" SET NOT NULL;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "nfse_retry_entries"
    ADD CONSTRAINT "nfse_retry_entries_company_id_companies_id_fk"
    FOREIGN KEY ("company_id")
    REFERENCES "public"."companies"("id")
    ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "nfse_retry_entries"
    ADD CONSTRAINT "nfse_retry_entries_issuer_id_issuers_id_fk"
    FOREIGN KEY ("issuer_id")
    REFERENCES "public"."issuers"("id")
    ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "nfse_retry_entries"
    ADD CONSTRAINT "nfse_retry_entries_service_invoice_id_service_invoices_id_fk"
    FOREIGN KEY ("service_invoice_id")
    REFERENCES "public"."service_invoices"("id")
    ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "nfse_retry_entries_company_updated_idx"
  ON "nfse_retry_entries" USING btree ("company_id", "updated_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "nfse_retry_entries_issuer_env_idx"
  ON "nfse_retry_entries" USING btree ("issuer_id", "environment");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "nfse_retry_entries_service_invoice_id_idx"
  ON "nfse_retry_entries" USING btree ("service_invoice_id");
