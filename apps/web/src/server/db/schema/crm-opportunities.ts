import { sql } from "drizzle-orm";
import {
  boolean,
  date,
  index,
  integer,
  numeric,
  pgEnum,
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
import { crmLossReasons } from "./crm-loss-reasons";
import { crmPipelineStages } from "./crm-pipeline-stages";
import { crmPipelines } from "./crm-pipelines";

export const crmSaleTypeEnum = pgEnum("crm_sale_type", [
  "product",
  "one_time_service",
  "recurring_service",
  "mixed",
]);

export const crmOpportunityStatusEnum = pgEnum("crm_opportunity_status", [
  "open",
  "won",
  "lost",
]);

export const crmConversionStatusEnum = pgEnum("crm_conversion_status", [
  "none",
  "pending_registration",
  "linked",
]);

export const crmOpportunities = pgTable(
  "crm_opportunities",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    pipelineId: uuid("pipeline_id")
      .notNull()
      .references(() => crmPipelines.id, { onDelete: "restrict" }),
    stageId: uuid("stage_id")
      .notNull()
      .references(() => crmPipelineStages.id, { onDelete: "restrict" }),
    accountId: uuid("account_id")
      .notNull()
      .references(() => crmAccounts.id, { onDelete: "cascade" }),
    ownerUserId: text("owner_user_id").references(() => users.id, { onDelete: "set null" }),
    title: varchar("title", { length: 180 }).notNull(),
    saleType: crmSaleTypeEnum("sale_type").notNull().default("product"),
    status: crmOpportunityStatusEnum("status").notNull().default("open"),
    isInboxLead: boolean("is_inbox_lead").notNull().default(false),
    estimatedOneTimeAmount: numeric("estimated_one_time_amount", { precision: 12, scale: 2 }),
    estimatedMrrAmount: numeric("estimated_mrr_amount", { precision: 12, scale: 2 }),
    expectedCloseDate: date("expected_close_date", { mode: "date" }),
    origin: varchar("origin", { length: 48 }).notNull().default("manual"),
    notes: text("notes"),
    conversionStatus: crmConversionStatusEnum("conversion_status").notNull().default("none"),
    conversionPendingReason: text("conversion_pending_reason"),
    lossReasonId: uuid("loss_reason_id").references(() => crmLossReasons.id, {
      onDelete: "set null",
    }),
    lossNotes: text("loss_notes"),
    winIdempotencyKey: varchar("win_idempotency_key", { length: 120 }),
    version: integer("version").notNull().default(1),
    stageEnteredAt: timestamp("stage_entered_at", { mode: "date", withTimezone: true })
      .notNull()
      .defaultNow(),
    firstContactAt: timestamp("first_contact_at", { mode: "date", withTimezone: true }),
    wonAt: timestamp("won_at", { mode: "date", withTimezone: true }),
    lostAt: timestamp("lost_at", { mode: "date", withTimezone: true }),
    archivedAt: timestamp("archived_at", { mode: "date", withTimezone: true }),
    createdByUserId: text("created_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { mode: "date" }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { mode: "date" }).notNull().defaultNow(),
  },
  (table) => [
    index("crm_opportunities_company_id_idx").on(table.companyId),
    index("crm_opportunities_company_stage_idx").on(table.companyId, table.status, table.stageId),
    index("crm_opportunities_company_owner_idx").on(table.companyId, table.ownerUserId, table.status),
    index("crm_opportunities_account_id_idx").on(table.accountId),
    uniqueIndex("crm_opportunities_company_win_idempotency_uidx")
      .on(table.companyId, table.winIdempotencyKey)
      .where(sql`${table.winIdempotencyKey} IS NOT NULL`),
  ],
);
