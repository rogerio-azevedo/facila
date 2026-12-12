-- 0027_crm_proposals_engine.sql
-- Evolução do motor de Propostas / Orçamentos do CRM:
-- revisões (parent_proposal_id), escopo da visita, frete, descontos separados,
-- envio nativo por e-mail/WhatsApp auditado (crm_proposal_communications),
-- templates e notificações por empresa, e vínculo direto com Contas a Receber.
-- 100% aditiva e idempotente.

ALTER TYPE "public"."crm_opportunity_link_target" ADD VALUE IF NOT EXISTS 'account_receivable';
--> statement-breakpoint

ALTER TABLE "company_crm_settings"
  ADD COLUMN IF NOT EXISTS "proposal_email_subject_template" varchar(240) NOT NULL DEFAULT 'Proposta / Orçamento {{proposta}} — {{empresa}}';
--> statement-breakpoint
ALTER TABLE "company_crm_settings"
  ADD COLUMN IF NOT EXISTS "proposal_email_body_template" text NOT NULL DEFAULT E'Olá {{contato}},\n\nSegue nossa proposta / orçamento {{proposta}} preparada pela {{empresa}}.\nVocê pode visualizar todos os detalhes e aprovar diretamente pelo botão abaixo.\n\nQualquer dúvida, estou à disposição!';
--> statement-breakpoint
ALTER TABLE "company_crm_settings"
  ADD COLUMN IF NOT EXISTS "auto_move_stage_on_proposal_sent" boolean NOT NULL DEFAULT true;
--> statement-breakpoint
ALTER TABLE "company_crm_settings"
  ADD COLUMN IF NOT EXISTS "notify_owner_on_proposal_events" boolean NOT NULL DEFAULT true;
--> statement-breakpoint
ALTER TABLE "company_crm_settings"
  ADD COLUMN IF NOT EXISTS "allow_sales_view_margin" boolean NOT NULL DEFAULT false;
--> statement-breakpoint

ALTER TABLE "crm_proposals"
  ADD COLUMN IF NOT EXISTS "parent_proposal_id" uuid REFERENCES "crm_proposals"("id") ON DELETE SET NULL;
--> statement-breakpoint
ALTER TABLE "crm_proposals"
  ADD COLUMN IF NOT EXISTS "freight_amount" numeric(12, 2) NOT NULL DEFAULT '0.00';
--> statement-breakpoint
ALTER TABLE "crm_proposals"
  ADD COLUMN IF NOT EXISTS "mrr_discount_amount" numeric(12, 2) NOT NULL DEFAULT '0.00';
--> statement-breakpoint
ALTER TABLE "crm_proposals"
  ADD COLUMN IF NOT EXISTS "scope_summary" text;
--> statement-breakpoint
ALTER TABLE "crm_proposals"
  ADD COLUMN IF NOT EXISTS "delivery_terms" varchar(240);
--> statement-breakpoint
ALTER TABLE "crm_proposals"
  ADD COLUMN IF NOT EXISTS "warranty_terms" varchar(240);
--> statement-breakpoint
ALTER TABLE "crm_proposals"
  ADD COLUMN IF NOT EXISTS "internal_notes" text;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "crm_proposals_company_status_idx"
  ON "crm_proposals" USING btree ("company_id", "status");
--> statement-breakpoint

ALTER TABLE "crm_proposal_items"
  ADD COLUMN IF NOT EXISTS "section_name" varchar(120);
--> statement-breakpoint
ALTER TABLE "crm_proposal_items"
  ADD COLUMN IF NOT EXISTS "detailed_description" text;
--> statement-breakpoint
ALTER TABLE "crm_proposal_items"
  ADD COLUMN IF NOT EXISTS "unit_cost_snapshot" numeric(15, 4);
--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "crm_proposal_communications" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "company_id" uuid NOT NULL REFERENCES "companies"("id") ON DELETE CASCADE,
  "proposal_id" uuid NOT NULL REFERENCES "crm_proposals"("id") ON DELETE CASCADE,
  "opportunity_id" uuid NOT NULL REFERENCES "crm_opportunities"("id") ON DELETE CASCADE,
  "channel" varchar(24) NOT NULL DEFAULT 'email',
  "recipient" text NOT NULL,
  "subject" text,
  "message_preview" text,
  "include_pdf_attachment" boolean NOT NULL DEFAULT false,
  "status" varchar(16) NOT NULL DEFAULT 'sent',
  "provider_message_id" text,
  "error_message" text,
  "sent_by_user_id" text REFERENCES "user"("id") ON DELETE SET NULL,
  "sent_at" timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "crm_proposal_comms_channel_check" CHECK ("channel" IN ('email', 'whatsapp_link', 'public_link')),
  CONSTRAINT "crm_proposal_comms_status_check" CHECK ("status" IN ('sent', 'failed'))
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "crm_proposal_comms_company_sent_idx"
  ON "crm_proposal_communications" USING btree ("company_id", "sent_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "crm_proposal_comms_proposal_sent_idx"
  ON "crm_proposal_communications" USING btree ("proposal_id", "sent_at");
