DO $$ BEGIN
  CREATE TYPE "public"."issuer_certificate_mode" AS ENUM(
    'own_a1',
    'delegated_issuer',
    'platform_proxy'
  );
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  CREATE TYPE "public"."issuer_proxy_status" AS ENUM(
    'pending_grant',
    'pending_acceptance',
    'active',
    'expired',
    'revoked'
  );
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
ALTER TABLE "issuers"
  ADD COLUMN IF NOT EXISTS "certificate_mode" "issuer_certificate_mode" DEFAULT 'own_a1' NOT NULL;
--> statement-breakpoint
ALTER TABLE "issuers"
  ADD COLUMN IF NOT EXISTS "proxy_issuer_id" uuid;
--> statement-breakpoint
ALTER TABLE "issuers"
  ADD COLUMN IF NOT EXISTS "proxy_authorization_status" "issuer_proxy_status";
--> statement-breakpoint
ALTER TABLE "issuers"
  ADD COLUMN IF NOT EXISTS "proxy_authorization_granted_at" timestamp;
--> statement-breakpoint
ALTER TABLE "issuers"
  ADD COLUMN IF NOT EXISTS "proxy_authorization_accepted_at" timestamp;
--> statement-breakpoint
ALTER TABLE "issuers"
  ADD COLUMN IF NOT EXISTS "proxy_authorization_expires_at" timestamp;
--> statement-breakpoint
ALTER TABLE "issuers"
  ADD COLUMN IF NOT EXISTS "proxy_authorization_verified_at" timestamp;
--> statement-breakpoint
ALTER TABLE "issuers"
  ADD COLUMN IF NOT EXISTS "proxy_authorization_protocol" text;
--> statement-breakpoint
ALTER TABLE "issuers"
  ADD COLUMN IF NOT EXISTS "proxy_authorization_notes" text;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "issuers"
    ADD CONSTRAINT "issuers_proxy_issuer_id_issuers_id_fk"
    FOREIGN KEY ("proxy_issuer_id")
    REFERENCES "public"."issuers"("id")
    ON DELETE restrict ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "issuers"
    ADD CONSTRAINT "issuers_proxy_not_self_check"
    CHECK ("proxy_issuer_id" IS NULL OR "proxy_issuer_id" <> "id");
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "issuers"
    ADD CONSTRAINT "issuers_delegated_requires_proxy_check"
    CHECK ("certificate_mode" <> 'delegated_issuer' OR "proxy_issuer_id" IS NOT NULL);
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "issuers_proxy_issuer_id_idx"
  ON "issuers" USING btree ("proxy_issuer_id");
--> statement-breakpoint
ALTER TABLE "service_invoices"
  ADD COLUMN IF NOT EXISTS "signed_by_issuer_id" uuid;
--> statement-breakpoint
ALTER TABLE "service_invoices"
  ADD COLUMN IF NOT EXISTS "emitted_by_user_id" text;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "service_invoices"
    ADD CONSTRAINT "service_invoices_signed_by_issuer_id_issuers_id_fk"
    FOREIGN KEY ("signed_by_issuer_id")
    REFERENCES "public"."issuers"("id")
    ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "service_invoices"
    ADD CONSTRAINT "service_invoices_emitted_by_user_id_user_id_fk"
    FOREIGN KEY ("emitted_by_user_id")
    REFERENCES "public"."user"("id")
    ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "service_invoices_signed_by_issuer_id_idx"
  ON "service_invoices" USING btree ("signed_by_issuer_id");
