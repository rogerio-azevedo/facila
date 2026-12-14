-- 0028_contract_management_and_esignature.sql
-- Gestão de Contratos (CLM), Modelos Inteligentes com variáveis do ERP e
-- Motor Nativo de Assinatura Eletrônica Avançada (MP 2.200-2/2001, Lei 14.063/2020, Art. 784 §4º CPC).
-- 100% aditiva e idempotente.

ALTER TYPE "public"."contract_status" ADD VALUE IF NOT EXISTS 'draft';
--> statement-breakpoint
ALTER TYPE "public"."contract_status" ADD VALUE IF NOT EXISTS 'pending_signature';
--> statement-breakpoint

DO $$ BEGIN
  CREATE TYPE "public"."contract_template_category" AS ENUM (
    'service_contract',
    'comodato',
    'addendum',
    'termination',
    'sales_contract',
    'nda',
    'other'
  );
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;
--> statement-breakpoint

DO $$ BEGIN
  CREATE TYPE "public"."contract_template_scope" AS ENUM (
    'contract',
    'proposal',
    'sales_order',
    'service_order',
    'client',
    'standalone'
  );
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;
--> statement-breakpoint

DO $$ BEGIN
  CREATE TYPE "public"."contract_document_kind" AS ENUM (
    'main',
    'addendum',
    'comodato',
    'termination',
    'sales',
    'nda',
    'other'
  );
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;
--> statement-breakpoint

DO $$ BEGIN
  CREATE TYPE "public"."contract_document_source" AS ENUM (
    'template',
    'external_pdf'
  );
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;
--> statement-breakpoint

DO $$ BEGIN
  CREATE TYPE "public"."contract_document_status" AS ENUM (
    'draft',
    'in_review',
    'pending_signature',
    'partially_signed',
    'signed',
    'rejected',
    'expired',
    'canceled'
  );
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;
--> statement-breakpoint

DO $$ BEGIN
  CREATE TYPE "public"."contract_signer_role" AS ENUM (
    'contractor',
    'client',
    'legal_representative',
    'guarantor',
    'witness',
    'other'
  );
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;
--> statement-breakpoint

DO $$ BEGIN
  CREATE TYPE "public"."contract_signer_status" AS ENUM (
    'pending',
    'invited',
    'viewed',
    'otp_verified',
    'signed',
    'rejected'
  );
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;
--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "company_contract_settings" (
  "company_id" uuid PRIMARY KEY NOT NULL REFERENCES "companies"("id") ON DELETE CASCADE,
  "code_prefix" varchar(16) NOT NULL DEFAULT 'CTR',
  "next_document_number" integer NOT NULL DEFAULT 1,
  "default_forum_city" varchar(120),
  "default_forum_state" varchar(2),
  "legal_rep_name" varchar(160),
  "legal_rep_cpf" varchar(24),
  "legal_rep_role" varchar(100),
  "legal_rep_email" varchar(255),
  "default_pades_issuer_id" uuid REFERENCES "issuers"("id") ON DELETE SET NULL,
  "seal_with_platform_certificate" boolean NOT NULL DEFAULT true,
  "auto_activate_contract_on_sign" boolean NOT NULL DEFAULT false,
  "default_expiration_days" integer NOT NULL DEFAULT 30,
  "expiry_alert_days" integer[] NOT NULL DEFAULT ARRAY[60, 30, 15]::integer[],
  "signature_reminder_days" integer[] NOT NULL DEFAULT ARRAY[3, 7]::integer[],
  "updated_by_user_id" text REFERENCES "user"("id") ON DELETE SET NULL,
  "created_at" timestamp NOT NULL DEFAULT now(),
  "updated_at" timestamp NOT NULL DEFAULT now()
);
--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "contract_templates" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "company_id" uuid NOT NULL REFERENCES "companies"("id") ON DELETE CASCADE,
  "name" varchar(180) NOT NULL,
  "description" text,
  "category" "public"."contract_template_category" NOT NULL DEFAULT 'service_contract',
  "source_scope" "public"."contract_template_scope" NOT NULL DEFAULT 'contract',
  "content_json" jsonb NOT NULL,
  "custom_fields_schema" jsonb NOT NULL DEFAULT '[]'::jsonb,
  "default_signers_config" jsonb NOT NULL DEFAULT '[]'::jsonb,
  "page_settings_json" jsonb NOT NULL DEFAULT '{}'::jsonb,
  "version" integer NOT NULL DEFAULT 1,
  "is_active" boolean NOT NULL DEFAULT true,
  "is_starter" boolean NOT NULL DEFAULT false,
  "created_by_user_id" text REFERENCES "user"("id") ON DELETE SET NULL,
  "archived_at" timestamp with time zone,
  "created_at" timestamp NOT NULL DEFAULT now(),
  "updated_at" timestamp NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "contract_templates_company_id_idx"
  ON "contract_templates" USING btree ("company_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "contract_templates_company_category_idx"
  ON "contract_templates" USING btree ("company_id", "category");
--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "contract_documents" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "company_id" uuid NOT NULL REFERENCES "companies"("id") ON DELETE CASCADE,
  "document_number" integer NOT NULL,
  "code" varchar(32) NOT NULL,
  "title" varchar(220) NOT NULL,
  "kind" "public"."contract_document_kind" NOT NULL DEFAULT 'main',
  "source_mode" "public"."contract_document_source" NOT NULL DEFAULT 'template',
  "status" "public"."contract_document_status" NOT NULL DEFAULT 'draft',
  "contract_id" uuid REFERENCES "contracts"("id") ON DELETE SET NULL,
  "client_id" uuid REFERENCES "clients"("id") ON DELETE SET NULL,
  "template_id" uuid REFERENCES "contract_templates"("id") ON DELETE SET NULL,
  "template_version" integer,
  "proposal_id" uuid REFERENCES "crm_proposals"("id") ON DELETE SET NULL,
  "sales_order_id" uuid REFERENCES "sales_orders"("id") ON DELETE SET NULL,
  "service_order_id" uuid REFERENCES "service_orders"("id") ON DELETE SET NULL,
  "readjustment_id" uuid REFERENCES "contract_readjustments"("id") ON DELETE SET NULL,
  "parent_document_id" uuid REFERENCES "contract_documents"("id") ON DELETE SET NULL,
  "signing_order_mode" varchar(16) NOT NULL DEFAULT 'parallel',
  "signature_level" varchar(24) NOT NULL DEFAULT 'advanced',
  "auto_activate_contract_on_sign" boolean NOT NULL DEFAULT false,
  "editor_content_json" jsonb,
  "rendered_content_json" jsonb,
  "custom_field_values_json" jsonb NOT NULL DEFAULT '{}'::jsonb,
  "context_snapshot_json" jsonb,
  "page_settings_json" jsonb NOT NULL DEFAULT '{}'::jsonb,
  "original_file_key" text,
  "original_file_name" text,
  "original_file_size" integer,
  "original_sha256" varchar(64),
  "signed_file_key" text,
  "signed_file_name" text,
  "signed_file_size" integer,
  "signed_sha256" varchar(64),
  "verification_code" varchar(32) NOT NULL,
  "pades_sealed" boolean NOT NULL DEFAULT false,
  "pades_signer_cn" text,
  "pades_sealed_at" timestamp with time zone,
  "tsa_provider" varchar(64),
  "tsa_timestamped_at" timestamp with time zone,
  "tsa_token_base64" text,
  "sent_at" timestamp with time zone,
  "expires_at" timestamp with time zone,
  "completed_at" timestamp with time zone,
  "canceled_at" timestamp with time zone,
  "cancel_reason" text,
  "notes" text,
  "created_by_user_id" text REFERENCES "user"("id") ON DELETE SET NULL,
  "archived_at" timestamp with time zone,
  "created_at" timestamp NOT NULL DEFAULT now(),
  "updated_at" timestamp NOT NULL DEFAULT now(),
  CONSTRAINT "contract_documents_signing_order_check" CHECK ("signing_order_mode" IN ('parallel', 'sequential')),
  CONSTRAINT "contract_documents_signature_level_check" CHECK ("signature_level" IN ('advanced', 'advanced_pades', 'qualified_icp'))
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "contract_documents_company_id_idx"
  ON "contract_documents" USING btree ("company_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "contract_documents_company_status_idx"
  ON "contract_documents" USING btree ("company_id", "status");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "contract_documents_contract_id_idx"
  ON "contract_documents" USING btree ("contract_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "contract_documents_client_id_idx"
  ON "contract_documents" USING btree ("client_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "contract_documents_proposal_id_idx"
  ON "contract_documents" USING btree ("proposal_id");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "contract_documents_company_code_uidx"
  ON "contract_documents" USING btree ("company_id", "code");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "contract_documents_verification_code_uidx"
  ON "contract_documents" USING btree ("verification_code");
--> statement-breakpoint

ALTER TABLE "contracts"
  ADD COLUMN IF NOT EXISTS "active_document_id" uuid REFERENCES "contract_documents"("id") ON DELETE SET NULL;
--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "contract_document_signers" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "company_id" uuid NOT NULL REFERENCES "companies"("id") ON DELETE CASCADE,
  "document_id" uuid NOT NULL REFERENCES "contract_documents"("id") ON DELETE CASCADE,
  "role" "public"."contract_signer_role" NOT NULL DEFAULT 'client',
  "role_label" varchar(100),
  "name" varchar(180) NOT NULL,
  "email" varchar(255) NOT NULL,
  "phone_whatsapp" varchar(32),
  "document_cpf" varchar(24),
  "company_name" varchar(180),
  "sign_order" integer NOT NULL DEFAULT 1,
  "auth_method" varchar(24) NOT NULL DEFAULT 'email_otp',
  "status" "public"."contract_signer_status" NOT NULL DEFAULT 'pending',
  "public_token" varchar(64) NOT NULL,
  "otp_hash" varchar(128),
  "otp_salt" varchar(64),
  "otp_expires_at" timestamp with time zone,
  "otp_attempts" integer NOT NULL DEFAULT 0,
  "otp_sent_at" timestamp with time zone,
  "otp_verified_at" timestamp with time zone,
  "signature_type" varchar(24),
  "signature_display_text" varchar(160),
  "signature_image_key" text,
  "selfie_image_key" text,
  "id_doc_image_key" text,
  "consent_accepted_at" timestamp with time zone,
  "consent_version" varchar(32),
  "first_viewed_at" timestamp with time zone,
  "last_viewed_at" timestamp with time zone,
  "view_count" integer NOT NULL DEFAULT 0,
  "signed_at" timestamp with time zone,
  "signed_ip" varchar(64),
  "signed_user_agent" text,
  "signed_geolocation_json" jsonb,
  "signed_document_hash_seen" varchar(64),
  "rejected_at" timestamp with time zone,
  "rejection_reason" text,
  "created_at" timestamp NOT NULL DEFAULT now(),
  "updated_at" timestamp NOT NULL DEFAULT now(),
  CONSTRAINT "contract_doc_signers_auth_method_check" CHECK ("auth_method" IN ('email_otp', 'email_otp_selfie', 'company_user_a1')),
  CONSTRAINT "contract_doc_signers_sig_type_check" CHECK ("signature_type" IS NULL OR "signature_type" IN ('drawn', 'typed', 'certificate_a1'))
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "contract_doc_signers_company_idx"
  ON "contract_document_signers" USING btree ("company_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "contract_doc_signers_document_idx"
  ON "contract_document_signers" USING btree ("document_id", "sign_order");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "contract_doc_signers_public_token_uidx"
  ON "contract_document_signers" USING btree ("public_token");
--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "contract_document_events" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "company_id" uuid NOT NULL REFERENCES "companies"("id") ON DELETE CASCADE,
  "document_id" uuid NOT NULL REFERENCES "contract_documents"("id") ON DELETE CASCADE,
  "signer_id" uuid REFERENCES "contract_document_signers"("id") ON DELETE SET NULL,
  "event_type" varchar(40) NOT NULL,
  "actor_type" varchar(24) NOT NULL DEFAULT 'internal_user',
  "actor_user_id" text REFERENCES "user"("id") ON DELETE SET NULL,
  "actor_label" varchar(180),
  "summary" text NOT NULL,
  "ip_address" varchar(64),
  "user_agent" text,
  "metadata_json" jsonb,
  "previous_event_hash" varchar(64),
  "event_hash" varchar(64) NOT NULL,
  "occurred_at" timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "contract_doc_events_actor_type_check" CHECK ("actor_type" IN ('internal_user', 'signer', 'system'))
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "contract_doc_events_company_idx"
  ON "contract_document_events" USING btree ("company_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "contract_doc_events_document_occurred_idx"
  ON "contract_document_events" USING btree ("document_id", "occurred_at");
--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "contract_document_communications" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "company_id" uuid NOT NULL REFERENCES "companies"("id") ON DELETE CASCADE,
  "document_id" uuid NOT NULL REFERENCES "contract_documents"("id") ON DELETE CASCADE,
  "signer_id" uuid REFERENCES "contract_document_signers"("id") ON DELETE SET NULL,
  "channel" varchar(24) NOT NULL DEFAULT 'email',
  "kind" varchar(32) NOT NULL DEFAULT 'invite',
  "recipient" text NOT NULL,
  "subject" text,
  "message_preview" text,
  "status" varchar(16) NOT NULL DEFAULT 'sent',
  "provider_message_id" text,
  "error_message" text,
  "sent_by_user_id" text REFERENCES "user"("id") ON DELETE SET NULL,
  "sent_at" timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "contract_doc_comms_channel_check" CHECK ("channel" IN ('email', 'whatsapp_link', 'public_link')),
  CONSTRAINT "contract_doc_comms_kind_check" CHECK ("kind" IN ('invite', 'otp', 'reminder', 'signed_copy', 'canceled_notice', 'rejected_notice')),
  CONSTRAINT "contract_doc_comms_status_check" CHECK ("status" IN ('sent', 'failed'))
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "contract_doc_comms_company_sent_idx"
  ON "contract_document_communications" USING btree ("company_id", "sent_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "contract_doc_comms_document_sent_idx"
  ON "contract_document_communications" USING btree ("document_id", "sent_at");
