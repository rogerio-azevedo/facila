import {
  index,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

import { users } from "./auth";
import { companies } from "./companies";
import { crmAccounts } from "./crm-accounts";
import { crmOpportunities } from "./crm-opportunities";

export const crmActivityTypeEnum = pgEnum("crm_activity_type", [
  "call",
  "whatsapp",
  "email",
  "visit",
  "meeting",
  "task",
  "note",
]);

export const crmActivityStatusEnum = pgEnum("crm_activity_status", [
  "pending",
  "completed",
  "canceled",
]);

export const crmActivities = pgTable(
  "crm_activities",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    accountId: uuid("account_id")
      .notNull()
      .references(() => crmAccounts.id, { onDelete: "cascade" }),
    opportunityId: uuid("opportunity_id").references(() => crmOpportunities.id, {
      onDelete: "cascade",
    }),
    ownerUserId: text("owner_user_id").references(() => users.id, { onDelete: "set null" }),
    type: crmActivityTypeEnum("type").notNull().default("task"),
    status: crmActivityStatusEnum("status").notNull().default("pending"),
    title: varchar("title", { length: 180 }).notNull(),
    dueAt: timestamp("due_at", { mode: "date", withTimezone: true }),
    completedAt: timestamp("completed_at", { mode: "date", withTimezone: true }),
    outcome: varchar("outcome", { length: 48 }),
    notes: text("notes"),
    aiVoiceTranscript: text("ai_voice_transcript"),
    createdByUserId: text("created_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { mode: "date" }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { mode: "date" }).notNull().defaultNow(),
  },
  (table) => [
    index("crm_activities_company_id_idx").on(table.companyId),
    index("crm_activities_owner_status_due_idx").on(
      table.companyId,
      table.ownerUserId,
      table.status,
      table.dueAt,
    ),
    index("crm_activities_opportunity_status_idx").on(
      table.companyId,
      table.opportunityId,
      table.status,
      table.dueAt,
    ),
    index("crm_activities_account_created_idx").on(table.accountId, table.createdAt),
  ],
);
