CREATE TABLE IF NOT EXISTS "billing_communications" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "company_id" uuid NOT NULL REFERENCES "companies"("id") ON DELETE CASCADE,
  "account_receivable_id" uuid NOT NULL,
  "channel" varchar(16) DEFAULT 'email' NOT NULL,
  "kind" varchar(32) NOT NULL,
  "recipient" text NOT NULL,
  "subject" text,
  "status" varchar(16) DEFAULT 'sent' NOT NULL,
  "provider_message_id" text,
  "error_message" text,
  "sent_by_user_id" text REFERENCES "user"("id") ON DELETE SET NULL,
  "sent_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "billing_communications"
    ADD CONSTRAINT "bc_receivable_scope_fk"
    FOREIGN KEY ("company_id", "account_receivable_id")
    REFERENCES "accounts_receivable"("company_id", "id") ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "billing_communications"
    ADD CONSTRAINT "bc_channel_check"
    CHECK ("channel" IN ('email', 'whatsapp'));
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "billing_communications"
    ADD CONSTRAINT "bc_kind_check"
    CHECK ("kind" IN ('invoice_package', 'manual_resend', 'reminder_before', 'due_today', 'overdue'));
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "billing_communications"
    ADD CONSTRAINT "bc_status_check"
    CHECK ("status" IN ('sent', 'failed'));
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "bc_receivable_sent_at_idx"
  ON "billing_communications" ("account_receivable_id", "sent_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "bc_company_sent_at_idx"
  ON "billing_communications" ("company_id", "sent_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "bc_dunning_dedupe_idx"
  ON "billing_communications" ("account_receivable_id", "kind", "status", "sent_at");
