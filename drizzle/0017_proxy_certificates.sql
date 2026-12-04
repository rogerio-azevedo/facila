DO $$ BEGIN
  CREATE TYPE "public"."proxy_certificate_holder_type" AS ENUM(
    'cpf',
    'cnpj'
  );
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  CREATE TYPE "public"."proxy_certificate_status" AS ENUM(
    'active',
    'inactive'
  );
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "proxy_certificates" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "company_id" uuid NOT NULL,
  "label" text NOT NULL,
  "holder_type" "proxy_certificate_holder_type" NOT NULL,
  "holder_document" text NOT NULL,
  "holder_name" text NOT NULL,
  "certificate_file_key" text NOT NULL,
  "certificate_file_name" text NOT NULL,
  "certificate_uploaded_at" timestamp NOT NULL,
  "certificate_expires_at" timestamp NOT NULL,
  "certificate_subject_cn" text NOT NULL,
  "certificate_password_ciphertext" text NOT NULL,
  "status" "proxy_certificate_status" DEFAULT 'active' NOT NULL,
  "created_at" timestamp DEFAULT now() NOT NULL,
  "updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "proxy_certificates"
    ADD CONSTRAINT "proxy_certificates_company_id_companies_id_fk"
    FOREIGN KEY ("company_id")
    REFERENCES "public"."companies"("id")
    ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "proxy_certificates_company_id_idx"
  ON "proxy_certificates" USING btree ("company_id");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "proxy_certificates_company_doc_idx"
  ON "proxy_certificates" USING btree ("company_id", "holder_document");
--> statement-breakpoint
ALTER TABLE "issuers"
  ADD COLUMN IF NOT EXISTS "proxy_certificate_id" uuid;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "issuers"
    ADD CONSTRAINT "issuers_proxy_certificate_id_proxy_certificates_id_fk"
    FOREIGN KEY ("proxy_certificate_id")
    REFERENCES "public"."proxy_certificates"("id")
    ON DELETE restrict ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "issuers_proxy_certificate_id_idx"
  ON "issuers" USING btree ("proxy_certificate_id");
--> statement-breakpoint
ALTER TABLE "issuers"
  DROP CONSTRAINT IF EXISTS "issuers_delegated_requires_proxy_check";
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "issuers"
    ADD CONSTRAINT "issuers_proxy_target_exclusive_check"
    CHECK (NOT ("proxy_issuer_id" IS NOT NULL AND "proxy_certificate_id" IS NOT NULL));
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "issuers"
    ADD CONSTRAINT "issuers_delegated_requires_proxy_check"
    CHECK (
      "certificate_mode" <> 'delegated_issuer'
      OR (("proxy_issuer_id" IS NOT NULL) <> ("proxy_certificate_id" IS NOT NULL))
    );
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
ALTER TABLE "service_invoices"
  ADD COLUMN IF NOT EXISTS "signed_by_proxy_certificate_id" uuid;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "service_invoices"
    ADD CONSTRAINT "service_invoices_signed_by_proxy_certificate_id_proxy_certificates_id_fk"
    FOREIGN KEY ("signed_by_proxy_certificate_id")
    REFERENCES "public"."proxy_certificates"("id")
    ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "service_invoices_signed_by_proxy_certificate_id_idx"
  ON "service_invoices" USING btree ("signed_by_proxy_certificate_id");
