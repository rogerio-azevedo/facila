import { sql } from "drizzle-orm";
import {
  index,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

import { users } from "./auth";
import { companies } from "./companies";
import { crmAccounts } from "./crm-accounts";
import { crmOpportunities } from "./crm-opportunities";

export const crmEvents = pgTable(
  "crm_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    accountId: uuid("account_id").references(() => crmAccounts.id, { onDelete: "cascade" }),
    opportunityId: uuid("opportunity_id").references(() => crmOpportunities.id, {
      onDelete: "cascade",
    }),
    actorUserId: text("actor_user_id").references(() => users.id, { onDelete: "set null" }),
    actorLabel: varchar("actor_label", { length: 140 }),
    eventType: varchar("event_type", { length: 64 }).notNull(),
    idempotencyKey: varchar("idempotency_key", { length: 120 }),
    summary: text("summary").notNull(),
    metadata: jsonb("metadata").$type<Record<string, unknown> | null>(),
    createdAt: timestamp("created_at", { mode: "date", withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("crm_events_company_id_idx").on(table.companyId),
    index("crm_events_opportunity_created_idx").on(
      table.companyId,
      table.opportunityId,
      table.createdAt,
    ),
    index("crm_events_account_created_idx").on(table.companyId, table.accountId, table.createdAt),
    uniqueIndex("crm_events_company_idempotency_uidx")
      .on(table.companyId, table.idempotencyKey)
      .where(sql`${table.idempotencyKey} IS NOT NULL`),
  ],
);
