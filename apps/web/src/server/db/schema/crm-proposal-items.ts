import {
  index,
  integer,
  numeric,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

import { companies } from "./companies";
import { crmProposals } from "./crm-proposals";
import { products } from "./products";
import { serviceCatalog } from "./service-catalog";

export const crmProposalItemKindEnum = pgEnum("crm_proposal_item_kind", [
  "product",
  "service",
  "custom",
]);

export const crmProposalBillingKindEnum = pgEnum("crm_proposal_billing_kind", [
  "one_time",
  "recurring",
]);

export const crmProposalItems = pgTable(
  "crm_proposal_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    proposalId: uuid("proposal_id")
      .notNull()
      .references(() => crmProposals.id, { onDelete: "cascade" }),
    lineNumber: integer("line_number").notNull(),
    itemKind: crmProposalItemKindEnum("item_kind").notNull().default("product"),
    billingKind: crmProposalBillingKindEnum("billing_kind").notNull().default("one_time"),
    productId: uuid("product_id").references(() => products.id, { onDelete: "set null" }),
    serviceCatalogId: uuid("service_catalog_id").references(() => serviceCatalog.id, {
      onDelete: "set null",
    }),
    sectionName: varchar("section_name", { length: 120 }),
    skuOrCode: varchar("sku_or_code", { length: 64 }),
    description: varchar("description", { length: 180 }).notNull(),
    detailedDescription: text("detailed_description"),
    unit: varchar("unit", { length: 16 }).notNull().default("UN"),
    quantity: numeric("quantity", { precision: 15, scale: 4 }).notNull(),
    unitPrice: numeric("unit_price", { precision: 15, scale: 4 }).notNull(),
    unitCostSnapshot: numeric("unit_cost_snapshot", { precision: 15, scale: 4 }),
    discount: numeric("discount", { precision: 12, scale: 2 }).notNull().default("0.00"),
    totalPrice: numeric("total_price", { precision: 12, scale: 2 }).notNull(),
    billingCycle: varchar("billing_cycle", { length: 16 }),
    createdAt: timestamp("created_at", { mode: "date" }).notNull().defaultNow(),
  },
  (table) => [
    index("crm_proposal_items_company_id_idx").on(table.companyId),
    index("crm_proposal_items_proposal_id_idx").on(table.proposalId),
  ],
);
