import { sql } from "drizzle-orm";
import {
  check,
  foreignKey,
  index,
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { bankAccounts } from "./bank-accounts";
import { companies } from "./companies";

export const bankWebhookEvents = pgTable(
  "bank_webhook_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    bankAccountId: uuid("bank_account_id").notNull(),
    provider: varchar("provider", { length: 24 }).notNull().default("inter"),
    externalEventId: varchar("external_event_id", { length: 160 }),
    payload: jsonb("payload").notNull(),
    status: varchar("status", { length: 24 }).notNull().default("received"),
    resultDetail: text("result_detail"),
    errorMessage: text("error_message"),
    processedAt: timestamp("processed_at", { mode: "date", withTimezone: true }),
    createdAt: timestamp("created_at", { mode: "date" }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { mode: "date" }).notNull().defaultNow(),
  },
  (table) => [
    foreignKey({
      name: "bwe_bank_account_scope_fk",
      columns: [table.companyId, table.bankAccountId],
      foreignColumns: [bankAccounts.companyId, bankAccounts.id],
    }).onDelete("cascade"),
    index("bwe_account_created_idx").on(table.bankAccountId, table.createdAt),
    index("bwe_external_idx").on(table.bankAccountId, table.externalEventId),
    check(
      "bwe_status_check",
      sql`${table.status} IN ('received', 'processed', 'ignored', 'failed')`,
    ),
  ],
);
