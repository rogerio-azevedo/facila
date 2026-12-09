DO $$ BEGIN
  CREATE TYPE "public"."preventive_frequency" AS ENUM('monthly', 'bimonthly', 'quarterly', 'semiannual', 'annual');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "contract_service_plans" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "company_id" uuid NOT NULL REFERENCES "companies"("id") ON DELETE cascade,
  "contract_id" uuid NOT NULL REFERENCES "contracts"("id") ON DELETE cascade,
  "name" varchar(140) NOT NULL,
  "type_id" uuid REFERENCES "service_order_types"("id") ON DELETE set null,
  "checklist_template_id" uuid REFERENCES "checklist_templates"("id") ON DELETE set null,
  "default_technician_id" text REFERENCES "user"("id") ON DELETE set null,
  "frequency" "preventive_frequency" DEFAULT 'monthly' NOT NULL,
  "day_of_month" integer DEFAULT 10 NOT NULL,
  "lead_days" integer DEFAULT 5 NOT NULL,
  "next_run_date" date NOT NULL,
  "last_run_date" date,
  "last_generated_order_id" uuid REFERENCES "service_orders"("id") ON DELETE set null,
  "active" boolean DEFAULT true NOT NULL,
  "notes" text,
  "created_at" timestamp DEFAULT now() NOT NULL,
  "updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "contract_service_plans_company_idx" ON "contract_service_plans" USING btree ("company_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "contract_service_plans_contract_idx" ON "contract_service_plans" USING btree ("contract_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "contract_service_plans_due_idx" ON "contract_service_plans" USING btree ("active","next_run_date");
