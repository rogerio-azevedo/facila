import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  index,
  numeric,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { users } from "./auth";
import { companies } from "./companies";

export const bankAccounts = pgTable(
  "bank_accounts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    accountType: varchar("account_type", { length: 24 }).notNull().default("checking"),
    bankCode: varchar("bank_code", { length: 16 }),
    bankName: text("bank_name"),
    agency: varchar("agency", { length: 16 }),
    agencyDigit: varchar("agency_digit", { length: 4 }),
    accountNumber: varchar("account_number", { length: 32 }),
    accountDigit: varchar("account_digit", { length: 4 }),
    lateFeePercent: numeric("late_fee_percent", { precision: 5, scale: 2 }),
    dailyInterestPercent: numeric("daily_interest_percent", { precision: 5, scale: 4 }),
    paymentInstructions: text("payment_instructions"),
    currency: varchar("currency", { length: 3 }).notNull().default("BRL"),
    isDefault: boolean("is_default").notNull().default(false),
    status: varchar("status", { length: 24 }).notNull().default("active"),
    statementSyncStartDate: date("statement_sync_start_date", { mode: "date" }),
    interClientId: text("inter_client_id"),
    interClientSecretCiphertext: text("inter_client_secret_ciphertext"),
    interCertFileKey: text("inter_cert_file_key"),
    interCertFilename: text("inter_cert_filename"),
    interKeyFileKey: text("inter_key_file_key"),
    interCredentialsUploadedAt: timestamp("inter_credentials_uploaded_at", {
      mode: "date",
      withTimezone: true,
    }),
    interWebhookToken: varchar("inter_webhook_token", { length: 128 }),
    interWebhookRegisteredAt: timestamp("inter_webhook_registered_at", {
      mode: "date",
      withTimezone: true,
    }),
    interBaseUrl: text("inter_base_url"),
    interOauthScopes: text("inter_oauth_scopes"),
    interAccessTokenCiphertext: text("inter_access_token_ciphertext"),
    interAccessTokenExpiresAt: timestamp("inter_access_token_expires_at", {
      mode: "date",
      withTimezone: true,
    }),
    interLastSyncAt: timestamp("inter_last_sync_at", { mode: "date", withTimezone: true }),
    interLastBalance: numeric("inter_last_balance", { precision: 14, scale: 2 }),
    interLastBalanceAt: timestamp("inter_last_balance_at", { mode: "date", withTimezone: true }),
    archivedAt: timestamp("archived_at", { mode: "date", withTimezone: true }),
    createdByUserId: text("created_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { mode: "date" }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { mode: "date" }).notNull().defaultNow(),
  },
  (table) => [
    unique("bank_accounts_company_id_id_unique").on(table.companyId, table.id),
    uniqueIndex("bank_accounts_inter_webhook_token_uidx")
      .on(table.interWebhookToken)
      .where(sql`${table.interWebhookToken} IS NOT NULL`),
    uniqueIndex("bank_accounts_company_default_uidx")
      .on(table.companyId)
      .where(
        sql`${table.isDefault} = true AND ${table.status} = 'active' AND ${table.archivedAt} IS NULL`,
      ),
    index("bank_accounts_company_status_idx").on(table.companyId, table.status),
    check(
      "bank_accounts_type_check",
      sql`${table.accountType} IN ('checking', 'savings', 'cash', 'investment')`,
    ),
    check(
      "bank_accounts_status_check",
      sql`${table.status} IN ('active', 'inactive', 'archived')`,
    ),
  ],
);
