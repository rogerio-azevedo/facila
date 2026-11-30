CREATE TABLE IF NOT EXISTS "bank_reconciliation_rules" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "company_id" uuid NOT NULL REFERENCES "companies"("id") ON DELETE CASCADE,
  "bank_account_id" uuid,
  "match_text" text NOT NULL,
  "direction" varchar(16) NOT NULL,
  "category_id" uuid,
  "cost_center_id" uuid,
  "supplier_id" uuid,
  "auto_apply" boolean DEFAULT false NOT NULL,
  "priority" integer DEFAULT 100 NOT NULL,
  "is_active" boolean DEFAULT true NOT NULL,
  "created_at" timestamp DEFAULT now() NOT NULL,
  "updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "bank_reconciliation_rules"
    ADD CONSTRAINT "brr_bank_account_scope_fk"
    FOREIGN KEY ("company_id", "bank_account_id")
    REFERENCES "bank_accounts"("company_id", "id") ON DELETE RESTRICT;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "bank_reconciliation_rules"
    ADD CONSTRAINT "brr_category_scope_fk"
    FOREIGN KEY ("company_id", "category_id")
    REFERENCES "financial_categories"("company_id", "id") ON DELETE RESTRICT;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "bank_reconciliation_rules"
    ADD CONSTRAINT "brr_cost_center_scope_fk"
    FOREIGN KEY ("company_id", "cost_center_id")
    REFERENCES "cost_centers"("company_id", "id") ON DELETE RESTRICT;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "bank_reconciliation_rules"
    ADD CONSTRAINT "brr_supplier_scope_fk"
    FOREIGN KEY ("company_id", "supplier_id")
    REFERENCES "suppliers"("company_id", "id") ON DELETE RESTRICT;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "bank_reconciliation_rules"
    ADD CONSTRAINT "brr_direction_check"
    CHECK ("direction" IN ('credit', 'debit'));
EXCEPTION WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "brr_company_active_priority_idx"
  ON "bank_reconciliation_rules" ("company_id", "is_active", "priority");
