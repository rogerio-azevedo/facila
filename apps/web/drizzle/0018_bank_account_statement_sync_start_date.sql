ALTER TABLE "bank_accounts"
  ADD COLUMN IF NOT EXISTS "statement_sync_start_date" date;
