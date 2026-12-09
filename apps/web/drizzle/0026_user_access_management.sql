-- 0026_user_access_management.sql
-- Fundação de gestão de usuários, ciclo de vida de vínculos, convites seguros (token_hash),
-- recuperação de senha pelo titular e auditoria imutável de acessos.
-- 100% aditiva e idempotente (mantém compatibilidade total com dados e perfis legados).

DO $$ BEGIN
  CREATE TYPE "company_member_status" AS ENUM ('active', 'suspended');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;
--> statement-breakpoint

ALTER TABLE "user"
  ADD COLUMN IF NOT EXISTS "token_version" integer NOT NULL DEFAULT 1;
--> statement-breakpoint
ALTER TABLE "user"
  ADD COLUMN IF NOT EXISTS "last_active_company_id" uuid REFERENCES "companies"("id") ON DELETE SET NULL;
--> statement-breakpoint

ALTER TABLE "company_members"
  ADD COLUMN IF NOT EXISTS "status" "company_member_status" NOT NULL DEFAULT 'active';
--> statement-breakpoint
ALTER TABLE "company_members"
  ADD COLUMN IF NOT EXISTS "suspended_at" timestamp;
--> statement-breakpoint
ALTER TABLE "company_members"
  ADD COLUMN IF NOT EXISTS "suspended_by_user_id" text REFERENCES "user"("id") ON DELETE SET NULL;
--> statement-breakpoint
ALTER TABLE "company_members"
  ADD COLUMN IF NOT EXISTS "suspended_reason" text;
--> statement-breakpoint
ALTER TABLE "company_members"
  ADD COLUMN IF NOT EXISTS "reactivated_at" timestamp;
--> statement-breakpoint
ALTER TABLE "company_members"
  ADD COLUMN IF NOT EXISTS "updated_at" timestamp NOT NULL DEFAULT now();
--> statement-breakpoint
ALTER TABLE "company_members"
  ADD COLUMN IF NOT EXISTS "access_version" integer NOT NULL DEFAULT 1;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "company_members_company_status_role_idx"
  ON "company_members" ("company_id", "status", "role");
--> statement-breakpoint

-- Convites: suporte a token_hash (SHA-256), metadados de reenvio/revogação/aceite
-- e unicidade transacional de convite ativo por (company_id, lower(email)).
ALTER TABLE "company_invitations"
  ALTER COLUMN "token" DROP NOT NULL;
--> statement-breakpoint
ALTER TABLE "company_invitations"
  ADD COLUMN IF NOT EXISTS "token_hash" text;
--> statement-breakpoint
ALTER TABLE "company_invitations"
  ADD COLUMN IF NOT EXISTS "revoked_by_user_id" text REFERENCES "user"("id") ON DELETE SET NULL;
--> statement-breakpoint
ALTER TABLE "company_invitations"
  ADD COLUMN IF NOT EXISTS "accepted_by_user_id" text REFERENCES "user"("id") ON DELETE SET NULL;
--> statement-breakpoint
ALTER TABLE "company_invitations"
  ADD COLUMN IF NOT EXISTS "resent_count" integer NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE "company_invitations"
  ADD COLUMN IF NOT EXISTS "last_sent_at" timestamp NOT NULL DEFAULT now();
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "company_invitations_token_hash_uidx"
  ON "company_invitations" ("token_hash")
  WHERE "token_hash" IS NOT NULL;
--> statement-breakpoint

-- Antes de criar o índice único parcial, revoga duplicatas antigas pendentes mantendo apenas a mais recente.
WITH ranked_pending AS (
  SELECT
    id,
    ROW_NUMBER() OVER (
      PARTITION BY company_id, lower(email)
      ORDER BY created_at DESC, id DESC
    ) AS rn
  FROM "company_invitations"
  WHERE accepted_at IS NULL AND revoked_at IS NULL
)
UPDATE "company_invitations" ci
SET revoked_at = now()
FROM ranked_pending rp
WHERE ci.id = rp.id AND rp.rn > 1;
--> statement-breakpoint

CREATE UNIQUE INDEX IF NOT EXISTS "company_invitations_active_company_email_uidx"
  ON "company_invitations" ("company_id", lower("email"))
  WHERE "accepted_at" IS NULL AND "revoked_at" IS NULL;
--> statement-breakpoint

-- Auditoria imutável de acessos por empresa
CREATE TABLE IF NOT EXISTS "company_access_events" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "company_id" uuid NOT NULL REFERENCES "companies"("id") ON DELETE CASCADE,
  "actor_user_id" text REFERENCES "user"("id") ON DELETE SET NULL,
  "actor_label" text,
  "is_acting_as" boolean NOT NULL DEFAULT false,
  "target_user_id" text REFERENCES "user"("id") ON DELETE SET NULL,
  "target_member_id" uuid,
  "target_invitation_id" uuid,
  "target_email" text,
  "event_type" text NOT NULL,
  "before_snapshot" jsonb,
  "after_snapshot" jsonb,
  "metadata" jsonb,
  "created_at" timestamp NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "company_access_events_company_created_idx"
  ON "company_access_events" ("company_id", "created_at" DESC);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "company_access_events_company_target_user_idx"
  ON "company_access_events" ("company_id", "target_user_id");
--> statement-breakpoint

-- Tokens de recuperação de senha controlados exclusivamente pelo titular via canal verificado
CREATE TABLE IF NOT EXISTS "password_reset_tokens" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "user_id" text NOT NULL REFERENCES "user"("id") ON DELETE CASCADE,
  "token_hash" text NOT NULL,
  "requested_by_user_id" text REFERENCES "user"("id") ON DELETE SET NULL,
  "expires_at" timestamp NOT NULL,
  "used_at" timestamp,
  "revoked_at" timestamp,
  "created_at" timestamp NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "password_reset_tokens_token_hash_uidx"
  ON "password_reset_tokens" ("token_hash");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "password_reset_tokens_user_created_idx"
  ON "password_reset_tokens" ("user_id", "created_at" DESC);
