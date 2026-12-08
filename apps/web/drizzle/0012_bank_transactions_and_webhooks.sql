DO $$ BEGIN
 ALTER TABLE "accounts_receivable" ADD CONSTRAINT "accounts_receivable_company_id_id_unique" UNIQUE("company_id","id");
EXCEPTION
 WHEN duplicate_object THEN null;
 WHEN duplicate_table THEN null;
END $$;--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "bank_transactions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"bank_account_id" uuid NOT NULL,
	"posted_at" date NOT NULL,
	"amount" numeric(12, 2) NOT NULL,
	"description" text NOT NULL,
	"document_number" varchar(128),
	"external_fit_id" varchar(160),
	"fingerprint_hash" varchar(64),
	"source" varchar(32) NOT NULL,
	"import_batch_id" varchar(128) NOT NULL,
	"status" varchar(24) DEFAULT 'unmatched' NOT NULL,
	"matched_account_receivable_id" uuid,
	"matched_account_payable_id" uuid,
	"transfer_pair_transaction_id" uuid,
	"category_id" uuid,
	"cost_center_id" uuid,
	"matched_at" timestamp with time zone,
	"matched_by_user_id" text,
	"notes" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "bank_transactions_company_id_id_unique" UNIQUE("company_id","id"),
	CONSTRAINT "bt_source_check" CHECK ("bank_transactions"."source" IN ('opening_balance', 'inter_webhook', 'inter_sync', 'inter_statement_api', 'ofx_import', 'cnab_return_import', 'manual', 'transfer')),
	CONSTRAINT "bt_status_check" CHECK ("bank_transactions"."status" IN ('unmatched', 'matched', 'ignored'))
);--> statement-breakpoint

DO $$ BEGIN
 ALTER TABLE "bank_transactions" ADD CONSTRAINT "bt_company_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint

DO $$ BEGIN
 ALTER TABLE "bank_transactions" ADD CONSTRAINT "bt_bank_account_scope_fk" FOREIGN KEY ("company_id","bank_account_id") REFERENCES "public"."bank_accounts"("company_id","id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint

DO $$ BEGIN
 ALTER TABLE "bank_transactions" ADD CONSTRAINT "bt_receivable_scope_fk" FOREIGN KEY ("company_id","matched_account_receivable_id") REFERENCES "public"."accounts_receivable"("company_id","id") ON DELETE restrict ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint

DO $$ BEGIN
 ALTER TABLE "bank_transactions" ADD CONSTRAINT "bt_payable_scope_fk" FOREIGN KEY ("company_id","matched_account_payable_id") REFERENCES "public"."accounts_payable"("company_id","id") ON DELETE restrict ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint

DO $$ BEGIN
 ALTER TABLE "bank_transactions" ADD CONSTRAINT "bt_transfer_pair_fk" FOREIGN KEY ("transfer_pair_transaction_id") REFERENCES "public"."bank_transactions"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint

DO $$ BEGIN
 ALTER TABLE "bank_transactions" ADD CONSTRAINT "bt_category_scope_fk" FOREIGN KEY ("company_id","category_id") REFERENCES "public"."financial_categories"("company_id","id") ON DELETE restrict ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint

DO $$ BEGIN
 ALTER TABLE "bank_transactions" ADD CONSTRAINT "bt_cost_center_scope_fk" FOREIGN KEY ("company_id","cost_center_id") REFERENCES "public"."cost_centers"("company_id","id") ON DELETE restrict ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint

DO $$ BEGIN
 ALTER TABLE "bank_transactions" ADD CONSTRAINT "bt_matched_by_user_id_fk" FOREIGN KEY ("matched_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint

CREATE UNIQUE INDEX IF NOT EXISTS "bank_transactions_external_fit_uidx" ON "bank_transactions" USING btree ("bank_account_id","external_fit_id") WHERE "bank_transactions"."external_fit_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "bank_transactions_account_posted_idx" ON "bank_transactions" USING btree ("bank_account_id","posted_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "bank_transactions_account_status_idx" ON "bank_transactions" USING btree ("bank_account_id","status");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "bank_transactions_company_posted_idx" ON "bank_transactions" USING btree ("company_id","posted_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "bank_transactions_import_batch_idx" ON "bank_transactions" USING btree ("import_batch_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "bank_transactions_category_idx" ON "bank_transactions" USING btree ("category_id");--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "bank_webhook_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"bank_account_id" uuid NOT NULL,
	"provider" varchar(24) DEFAULT 'inter' NOT NULL,
	"external_event_id" varchar(160),
	"payload" jsonb NOT NULL,
	"status" varchar(24) DEFAULT 'received' NOT NULL,
	"result_detail" text,
	"error_message" text,
	"processed_at" timestamp with time zone,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "bwe_status_check" CHECK ("bank_webhook_events"."status" IN ('received', 'processed', 'ignored', 'failed'))
);--> statement-breakpoint

DO $$ BEGIN
 ALTER TABLE "bank_webhook_events" ADD CONSTRAINT "bwe_company_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint

DO $$ BEGIN
 ALTER TABLE "bank_webhook_events" ADD CONSTRAINT "bwe_bank_account_scope_fk" FOREIGN KEY ("company_id","bank_account_id") REFERENCES "public"."bank_accounts"("company_id","id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint

CREATE INDEX IF NOT EXISTS "bwe_account_created_idx" ON "bank_webhook_events" USING btree ("bank_account_id","created_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "bwe_external_idx" ON "bank_webhook_events" USING btree ("bank_account_id","external_event_id");
