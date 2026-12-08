import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  check,
  date,
  foreignKey,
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
import { accountsPayable } from "./accounts-payable";
import { accountsReceivable } from "./accounts-receivable";
import { users } from "./auth";
import { bankAccounts } from "./bank-accounts";
import { companies } from "./companies";
import { costCenters } from "./cost-centers";
import { financialCategories } from "./financial-categories";

export const bankTransactions = pgTable(
  "bank_transactions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    bankAccountId: uuid("bank_account_id").notNull(),
    postedAt: date("posted_at", { mode: "date" }).notNull(),
    amount: numeric("amount", { precision: 12, scale: 2 }).notNull(),
    description: text("description").notNull(),
    documentNumber: varchar("document_number", { length: 128 }),
    externalFitId: varchar("external_fit_id", { length: 160 }),
    fingerprintHash: varchar("fingerprint_hash", { length: 64 }),
    source: varchar("source", { length: 32 }).notNull(),
    importBatchId: varchar("import_batch_id", { length: 128 }).notNull(),
    status: varchar("status", { length: 24 }).notNull().default("unmatched"),
    matchedAccountReceivableId: uuid("matched_account_receivable_id"),
    matchedAccountPayableId: uuid("matched_account_payable_id"),
    transferPairTransactionId: uuid("transfer_pair_transaction_id").references(
      (): AnyPgColumn => bankTransactions.id,
      { onDelete: "set null" },
    ),
    categoryId: uuid("category_id"),
    costCenterId: uuid("cost_center_id"),
    matchedAt: timestamp("matched_at", { mode: "date", withTimezone: true }),
    matchedByUserId: text("matched_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    notes: text("notes"),
    createdAt: timestamp("created_at", { mode: "date" }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { mode: "date" }).notNull().defaultNow(),
  },
  (table) => [
    unique("bank_transactions_company_id_id_unique").on(table.companyId, table.id),
    foreignKey({
      name: "bt_bank_account_scope_fk",
      columns: [table.companyId, table.bankAccountId],
      foreignColumns: [bankAccounts.companyId, bankAccounts.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "bt_receivable_scope_fk",
      columns: [table.companyId, table.matchedAccountReceivableId],
      foreignColumns: [accountsReceivable.companyId, accountsReceivable.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "bt_payable_scope_fk",
      columns: [table.companyId, table.matchedAccountPayableId],
      foreignColumns: [accountsPayable.companyId, accountsPayable.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "bt_category_scope_fk",
      columns: [table.companyId, table.categoryId],
      foreignColumns: [financialCategories.companyId, financialCategories.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "bt_cost_center_scope_fk",
      columns: [table.companyId, table.costCenterId],
      foreignColumns: [costCenters.companyId, costCenters.id],
    }).onDelete("restrict"),
    uniqueIndex("bank_transactions_external_fit_uidx")
      .on(table.bankAccountId, table.externalFitId)
      .where(sql`${table.externalFitId} IS NOT NULL`),
    index("bank_transactions_account_posted_idx").on(table.bankAccountId, table.postedAt),
    index("bank_transactions_account_status_idx").on(table.bankAccountId, table.status),
    index("bank_transactions_company_posted_idx").on(table.companyId, table.postedAt),
    index("bank_transactions_import_batch_idx").on(table.importBatchId),
    index("bank_transactions_category_idx").on(table.categoryId),
    check(
      "bt_source_check",
      sql`${table.source} IN ('opening_balance', 'inter_webhook', 'inter_sync', 'inter_statement_api', 'ofx_import', 'cnab_return_import', 'manual', 'transfer')`,
    ),
    check("bt_status_check", sql`${table.status} IN ('unmatched', 'matched', 'ignored')`),
  ],
);
