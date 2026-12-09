DO $$ BEGIN
  CREATE TYPE "public"."mobile_platform" AS ENUM('ios', 'android', 'web');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  CREATE TYPE "public"."ai_billing_mode" AS ENUM('platform_included', 'byok');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  CREATE TYPE "public"."ai_usage_feature" AS ENUM('voice_close', 'summary');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  CREATE TYPE "public"."ai_usage_status" AS ENUM('success', 'error', 'quota_exceeded');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "mobile_sessions" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "user_id" text NOT NULL REFERENCES "user"("id") ON DELETE cascade,
  "company_id" uuid NOT NULL REFERENCES "companies"("id") ON DELETE cascade,
  "device_name" text,
  "platform" "mobile_platform" DEFAULT 'android' NOT NULL,
  "app_version" text,
  "refresh_token_hash" text NOT NULL,
  "expo_push_token" text,
  "last_sync_at" timestamp,
  "last_used_at" timestamp DEFAULT now() NOT NULL,
  "expires_at" timestamp NOT NULL,
  "revoked_at" timestamp,
  "created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "mobile_sessions_refresh_hash_uidx" ON "mobile_sessions" USING btree ("refresh_token_hash");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "mobile_sessions_user_company_idx" ON "mobile_sessions" USING btree ("user_id","company_id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "mobile_sync_mutations" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "company_id" uuid NOT NULL REFERENCES "companies"("id") ON DELETE cascade,
  "user_id" text NOT NULL REFERENCES "user"("id") ON DELETE cascade,
  "client_mutation_id" text NOT NULL,
  "mutation_type" text NOT NULL,
  "entity_id" uuid,
  "applied_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "mobile_sync_mutations_company_client_id_uidx" ON "mobile_sync_mutations" USING btree ("company_id","client_mutation_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "mobile_sync_mutations_applied_idx" ON "mobile_sync_mutations" USING btree ("company_id","applied_at");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "company_ai_settings" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "company_id" uuid NOT NULL REFERENCES "companies"("id") ON DELETE cascade,
  "enabled" boolean DEFAULT true NOT NULL,
  "voice_close_enabled" boolean DEFAULT true NOT NULL,
  "mode" "ai_billing_mode" DEFAULT 'platform_included' NOT NULL,
  "provider" text DEFAULT 'google_gemini' NOT NULL,
  "model" text DEFAULT 'gemini-2.5-flash-lite' NOT NULL,
  "encrypted_api_key" text,
  "api_key_last4" text,
  "monthly_included_quota" integer DEFAULT 300 NOT NULL,
  "updated_by_user_id" text REFERENCES "user"("id") ON DELETE set null,
  "created_at" timestamp DEFAULT now() NOT NULL,
  "updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "company_ai_settings_company_uidx" ON "company_ai_settings" USING btree ("company_id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "ai_usage_logs" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "company_id" uuid NOT NULL REFERENCES "companies"("id") ON DELETE cascade,
  "user_id" text REFERENCES "user"("id") ON DELETE set null,
  "service_order_id" uuid REFERENCES "service_orders"("id") ON DELETE set null,
  "feature" "ai_usage_feature" DEFAULT 'voice_close' NOT NULL,
  "billing_mode" "ai_billing_mode" DEFAULT 'platform_included' NOT NULL,
  "model" text NOT NULL,
  "audio_duration_seconds" integer,
  "input_tokens" integer DEFAULT 0 NOT NULL,
  "output_tokens" integer DEFAULT 0 NOT NULL,
  "estimated_cost_usd" numeric(10, 6) DEFAULT '0' NOT NULL,
  "status" "ai_usage_status" DEFAULT 'success' NOT NULL,
  "error_message" text,
  "created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ai_usage_logs_company_created_idx" ON "ai_usage_logs" USING btree ("company_id","created_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ai_usage_logs_order_idx" ON "ai_usage_logs" USING btree ("service_order_id");
