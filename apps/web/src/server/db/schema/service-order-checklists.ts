import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  timestamp,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

import { checklistTemplates, type ChecklistTemplateItemSchema } from "./checklist-templates";
import { companies } from "./companies";
import { serviceOrders } from "./service-orders";

export type ServiceOrderChecklistEntry = ChecklistTemplateItemSchema & {
  status: "pending" | "ok" | "fail" | "na";
  value?: string | number | null;
  note?: string | null;
  answeredAt?: string | null;
};

export const serviceOrderChecklists = pgTable(
  "service_order_checklists",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    serviceOrderId: uuid("service_order_id")
      .notNull()
      .references(() => serviceOrders.id, { onDelete: "cascade" }),
    templateId: uuid("template_id").references(() => checklistTemplates.id, {
      onDelete: "set null",
    }),
    title: varchar("title", { length: 140 }).notNull(),
    items: jsonb("items").$type<ServiceOrderChecklistEntry[]>().notNull().default([]),
    completedCount: integer("completed_count").notNull().default(0),
    totalCount: integer("total_count").notNull().default(0),
    hasNonConformity: boolean("has_non_conformity").notNull().default(false),
    createdAt: timestamp("created_at", { mode: "date" }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { mode: "date" }).notNull().defaultNow(),
  },
  (table) => [
    index("service_order_checklists_company_id_idx").on(table.companyId),
    index("service_order_checklists_service_order_id_idx").on(table.serviceOrderId),
  ],
);
