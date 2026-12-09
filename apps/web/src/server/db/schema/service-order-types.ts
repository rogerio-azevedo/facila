import {
  boolean,
  index,
  integer,
  pgEnum,
  pgTable,
  timestamp,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

import { checklistTemplates, serviceOrderSegmentPackEnum } from "./checklist-templates";
import { companies } from "./companies";

export const serviceOrderCategoryEnum = pgEnum("service_order_category", [
  "installation",
  "preventive",
  "corrective",
  "removal",
  "inspection",
  "quote",
]);

export const serviceOrderBillingModeEnum = pgEnum("service_order_billing_mode", [
  "included_in_contract",
  "comodato",
  "warranty",
  "billable_now",
  "billable_next_cycle",
]);

export const serviceOrderTypes = pgTable(
  "service_order_types",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    name: varchar("name", { length: 120 }).notNull(),
    color: varchar("color", { length: 24 }).notNull().default("primary"),
    category: serviceOrderCategoryEnum("category").notNull().default("corrective"),
    defaultSlaResponseHours: integer("default_sla_response_hours").notNull().default(4),
    defaultSlaResolutionHours: integer("default_sla_resolution_hours").notNull().default(24),
    defaultDurationMinutes: integer("default_duration_minutes").notNull().default(60),
    defaultBillingMode: serviceOrderBillingModeEnum("default_billing_mode")
      .notNull()
      .default("billable_now"),
    requiresQuoteApproval: boolean("requires_quote_approval").notNull().default(false),
    defaultChecklistTemplateId: uuid("default_checklist_template_id").references(
      () => checklistTemplates.id,
      { onDelete: "set null" },
    ),
    segmentPack: serviceOrderSegmentPackEnum("segment_pack"),
    active: boolean("active").notNull().default(true),
    createdAt: timestamp("created_at", { mode: "date" }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { mode: "date" }).notNull().defaultNow(),
  },
  (table) => [index("service_order_types_company_id_idx").on(table.companyId)],
);
