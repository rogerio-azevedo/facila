CREATE TABLE IF NOT EXISTS "accounts_payable" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"supplier_id" uuid,
	"bank_account_id" uuid,
	"category_id" uuid,
	"cost_center_id" uuid,
	"recurrence_group_id" uuid,
	"installment_number" integer,
	"installment_total" integer,
	"description" text NOT NULL,
	"amount" numeric(12, 2) NOT NULL,
	"paid_amount" numeric(12, 2),
	"interest_amount" numeric(12, 2) DEFAULT '0.00' NOT NULL,
	"fine_amount" numeric(12, 2) DEFAULT '0.00' NOT NULL,
	"discount_amount" numeric(12, 2) DEFAULT '0.00' NOT NULL,
	"competence_date" date NOT NULL,
	"issue_date" date NOT NULL,
	"due_date" date NOT NULL,
	"status" varchar(24) DEFAULT 'pending' NOT NULL,
	"payment_date" date,
	"payment_method" varchar(24),
	"barcode" varchar(128),
	"document_number" varchar(64),
	"attachment_key" text,
	"attachment_filename" text,
	"attachment_mime" varchar(128),
	"attachment_size" integer,
	"attachment_uploaded_at" timestamp with time zone,
	"notes" text,
	"archived_at" timestamp with time zone,
	"created_by_user_id" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "accounts_payable_company_id_id_unique" UNIQUE("company_id","id"),
	CONSTRAINT "ap_status_check" CHECK ("accounts_payable"."status" IN ('pending', 'partially_paid', 'paid', 'canceled')),
	CONSTRAINT "ap_payment_method_check" CHECK ("accounts_payable"."payment_method" IS NULL OR "accounts_payable"."payment_method" IN ('pix', 'boleto', 'transfer', 'cash', 'credit_card', 'debit_card', 'other'))
);--> statement-breakpoint

DO $$ BEGIN
 ALTER TABLE "accounts_payable" ADD CONSTRAINT "ap_company_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint

DO $$ BEGIN
 ALTER TABLE "accounts_payable" ADD CONSTRAINT "ap_created_by_user_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint

DO $$ BEGIN
 ALTER TABLE "accounts_payable" ADD CONSTRAINT "ap_supplier_scope_fk" FOREIGN KEY ("company_id","supplier_id") REFERENCES "public"."suppliers"("company_id","id") ON DELETE restrict ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint

DO $$ BEGIN
 ALTER TABLE "accounts_payable" ADD CONSTRAINT "ap_bank_account_scope_fk" FOREIGN KEY ("company_id","bank_account_id") REFERENCES "public"."bank_accounts"("company_id","id") ON DELETE restrict ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint

DO $$ BEGIN
 ALTER TABLE "accounts_payable" ADD CONSTRAINT "ap_category_scope_fk" FOREIGN KEY ("company_id","category_id") REFERENCES "public"."financial_categories"("company_id","id") ON DELETE restrict ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint

DO $$ BEGIN
 ALTER TABLE "accounts_payable" ADD CONSTRAINT "ap_cost_center_scope_fk" FOREIGN KEY ("company_id","cost_center_id") REFERENCES "public"."cost_centers"("company_id","id") ON DELETE restrict ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint

CREATE INDEX IF NOT EXISTS "accounts_payable_company_due_status_idx" ON "accounts_payable" USING btree ("company_id","status","due_date");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "accounts_payable_company_competence_idx" ON "accounts_payable" USING btree ("company_id","competence_date");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "accounts_payable_supplier_id_idx" ON "accounts_payable" USING btree ("supplier_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "accounts_payable_category_id_idx" ON "accounts_payable" USING btree ("category_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "accounts_payable_recurrence_group_idx" ON "accounts_payable" USING btree ("recurrence_group_id") WHERE "accounts_payable"."recurrence_group_id" IS NOT NULL;
