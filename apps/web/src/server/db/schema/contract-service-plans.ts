import {
  boolean,
  date,
  index,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

import { users } from "./auth";
import { checklistTemplates } from "./checklist-templates";
import { companies } from "./companies";
import { contracts } from "./contracts";
import { serviceOrderTypes } from "./service-order-types";
import { serviceOrders } from "./service-orders";

export const preventiveFrequencyEnum = pgEnum("preventive_frequency", [
  "monthly",
  "bimonthly",
  "quarterly",
  "semiannual",
  "annual",
]);

export const contractServicePlans = pgTable(
  "contract_service_plans",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    contractId: uuid("contract_id")
      .notNull()
      .references(() => contracts.id, { onDelete: "cascade" }),
    name: varchar("name", { length: 140 }).notNull(),
    typeId: uuid("type_id").references(() => serviceOrderTypes.id, {
      onDelete: "set null",
    }),
    checklistTemplateId: uuid("checklist_template_id").references(
      () => checklistTemplates.id,
      { onDelete: "set null" },
    ),
    defaultTechnicianId: text("default_technician_id").references(() => users.id, {
      onDelete: "set null",
    }),
    frequency: preventiveFrequencyEnum("frequency").notNull().default("monthly"),
    dayOfMonth: integer("day_of_month").notNull().default(10),
    leadDays: integer("lead_days").notNull().default(5),
    nextRunDate: date("next_run_date", { mode: "date" }).notNull(),
    lastRunDate: date("last_run_date", { mode: "date" }),
    lastGeneratedOrderId: uuid("last_generated_order_id").references(
      () => serviceOrders.id,
      { onDelete: "set null" },
    ),
    active: boolean("active").notNull().default(true),
    notes: text("notes"),
    createdAt: timestamp("created_at", { mode: "date" }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { mode: "date" }).notNull().defaultNow(),
  },
  (table) => [
    index("contract_service_plans_company_idx").on(table.companyId),
    index("contract_service_plans_contract_idx").on(table.contractId),
    index("contract_service_plans_due_idx").on(table.active, table.nextRunDate),
  ],
);
