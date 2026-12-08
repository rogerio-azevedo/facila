ALTER TABLE "contracts"
  ADD COLUMN IF NOT EXISTS "original_amount" numeric(12, 2);
--> statement-breakpoint
UPDATE "contracts" AS c
SET "original_amount" = COALESCE(
  (
    SELECT r."previous_amount"
    FROM "contract_readjustments" AS r
    WHERE r."contract_id" = c."id"
    ORDER BY r."effective_date" ASC, r."created_at" ASC
    LIMIT 1
  ),
  c."amount"
)
WHERE c."original_amount" IS NULL;
--> statement-breakpoint
ALTER TABLE "contracts"
  ALTER COLUMN "original_amount" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "contracts"
  ADD COLUMN IF NOT EXISTS "has_penalty" boolean DEFAULT false NOT NULL;
--> statement-breakpoint
ALTER TABLE "contracts"
  ADD COLUMN IF NOT EXISTS "penalty_terms" text;
