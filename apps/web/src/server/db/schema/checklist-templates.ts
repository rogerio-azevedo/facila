import {
  boolean,
  index,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

import { companies } from "./companies";

export const serviceOrderSegmentPackEnum = pgEnum("service_order_segment_pack", [
  "security_monitoring",
  "hvac",
  "solar",
  "it_msp",
  "general",
]);

export type ChecklistTemplateItemSchema = {
  id: string;
  label: string;
  type: "ok_fail" | "text" | "number" | "select" | "photo";
  required: boolean;
  options?: string[];
  onFail?: {
    requirePhoto?: boolean;
    requireNote?: boolean;
    suggestFollowUp?: boolean;
  };
};

export const checklistTemplates = pgTable(
  "checklist_templates",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    name: varchar("name", { length: 140 }).notNull(),
    description: text("description"),
    segmentPack: serviceOrderSegmentPackEnum("segment_pack"),
    itemsSchema: jsonb("items_schema")
      .$type<ChecklistTemplateItemSchema[]>()
      .notNull()
      .default([]),
    active: boolean("active").notNull().default(true),
    createdAt: timestamp("created_at", { mode: "date" }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { mode: "date" }).notNull().defaultNow(),
  },
  (table) => [index("checklist_templates_company_id_idx").on(table.companyId)],
);
