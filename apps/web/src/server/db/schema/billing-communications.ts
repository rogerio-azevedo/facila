import { sql } from "drizzle-orm";
import {
  check,
  foreignKey,
  index,
  pgTable,
  text,
  timestamp,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { accountsReceivable } from "./accounts-receivable";
import { users } from "./auth";
import { companies } from "./companies";

export const billingCommunications = pgTable(
  "billing_communications",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    accountReceivableId: uuid("account_receivable_id").notNull(),
    channel: varchar("channel", { length: 16 }).notNull().default("email"),
    kind: varchar("kind", { length: 32 }).notNull(),
    recipient: text("recipient").notNull(),
    subject: text("subject"),
    status: varchar("status", { length: 16 }).notNull().default("sent"),
    providerMessageId: text("provider_message_id"),
    errorMessage: text("error_message"),
    sentByUserId: text("sent_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    sentAt: timestamp("sent_at", { mode: "date", withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    foreignKey({
      name: "bc_receivable_scope_fk",
      columns: [table.companyId, table.accountReceivableId],
      foreignColumns: [accountsReceivable.companyId, accountsReceivable.id],
    }).onDelete("cascade"),
    index("bc_receivable_sent_at_idx").on(table.accountReceivableId, table.sentAt),
    index("bc_company_sent_at_idx").on(table.companyId, table.sentAt),
    index("bc_dunning_dedupe_idx").on(
      table.accountReceivableId,
      table.kind,
      table.status,
      table.sentAt,
    ),
    check("bc_channel_check", sql`${table.channel} IN ('email', 'whatsapp')`),
    check(
      "bc_kind_check",
      sql`${table.kind} IN ('invoice_package', 'manual_resend', 'reminder_before', 'due_today', 'overdue')`,
    ),
    check("bc_status_check", sql`${table.status} IN ('sent', 'failed')`),
  ],
);
