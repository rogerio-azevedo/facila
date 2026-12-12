import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  check,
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
import { crmOpportunities } from "./crm-opportunities";

export const crmProposalStatusEnum = pgEnum("crm_proposal_status", [
  "draft",
  "sent",
  "viewed",
  "accepted",
  "rejected",
  "expired",
  "superseded",
]);

export const crmProposals = pgTable(
  "crm_proposals",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    opportunityId: uuid("opportunity_id")
      .notNull()
      .references(() => crmOpportunities.id, { onDelete: "cascade" }),
    parentProposalId: uuid("parent_proposal_id").references((): AnyPgColumn => crmProposals.id, {
      onDelete: "set null",
    }),
    proposalNumber: integer("proposal_number").notNull(),
    versionNumber: integer("version_number").notNull().default(1),
    code: varchar("code", { length: 32 }).notNull(),
    title: varchar("title", { length: 180 }).notNull(),
    status: crmProposalStatusEnum("status").notNull().default("draft"),
    publicToken: varchar("public_token", { length: 64 }).notNull(),
    validUntil: date("valid_until", { mode: "date" }),
    oneTimeSubtotal: numeric("one_time_subtotal", { precision: 12, scale: 2 })
      .notNull()
      .default("0.00"),
    mrrSubtotal: numeric("mrr_subtotal", { precision: 12, scale: 2 })
      .notNull()
      .default("0.00"),
    freightAmount: numeric("freight_amount", { precision: 12, scale: 2 })
      .notNull()
      .default("0.00"),
    discountAmount: numeric("discount_amount", { precision: 12, scale: 2 })
      .notNull()
      .default("0.00"),
    mrrDiscountAmount: numeric("mrr_discount_amount", { precision: 12, scale: 2 })
      .notNull()
      .default("0.00"),
    totalOneTimeAmount: numeric("total_one_time_amount", { precision: 12, scale: 2 })
      .notNull()
      .default("0.00"),
    totalMrrAmount: numeric("total_mrr_amount", { precision: 12, scale: 2 })
      .notNull()
      .default("0.00"),
    paymentMethod: varchar("payment_method", { length: 24 }).notNull().default("boleto"),
    installmentsCount: integer("installments_count").notNull().default(1),
    paymentTerms: text("payment_terms"),
    scopeSummary: text("scope_summary"),
    deliveryTerms: varchar("delivery_terms", { length: 240 }),
    warrantyTerms: varchar("warranty_terms", { length: 240 }),
    notes: text("notes"),
    internalNotes: text("internal_notes"),
    sentAt: timestamp("sent_at", { mode: "date", withTimezone: true }),
    firstViewedAt: timestamp("first_viewed_at", { mode: "date", withTimezone: true }),
    lastViewedAt: timestamp("last_viewed_at", { mode: "date", withTimezone: true }),
    viewCount: integer("view_count").notNull().default(0),
    acceptedAt: timestamp("accepted_at", { mode: "date", withTimezone: true }),
    acceptedByName: varchar("accepted_by_name", { length: 140 }),
    acceptedByDocument: varchar("accepted_by_document", { length: 24 }),
    acceptedByIp: varchar("accepted_by_ip", { length: 64 }),
    rejectedAt: timestamp("rejected_at", { mode: "date", withTimezone: true }),
    rejectionReason: text("rejection_reason"),
    createdByUserId: text("created_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { mode: "date" }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { mode: "date" }).notNull().defaultNow(),
  },
  (table) => [
    index("crm_proposals_company_id_idx").on(table.companyId),
    index("crm_proposals_company_status_idx").on(table.companyId, table.status),
    index("crm_proposals_opportunity_id_idx").on(table.opportunityId),
    uniqueIndex("crm_proposals_company_code_uidx").on(table.companyId, table.code),
    uniqueIndex("crm_proposals_public_token_uidx").on(table.publicToken),
    check("crm_proposals_installments_check", sql`${table.installmentsCount} >= 1`),
  ],
);
