import { sql } from "drizzle-orm";
import {
  index,
  numeric,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

import { accountsReceivable } from "./accounts-receivable";
import { assetUnits } from "./asset-units";
import { companies } from "./companies";
import { products } from "./products";
import { salesOrders } from "./sales-orders";
import { serviceCatalog } from "./service-catalog";
import { serviceOrderBillingModeEnum } from "./service-order-types";
import { serviceOrders } from "./service-orders";
import { stockLocations } from "./stock-locations";

export const serviceOrderItemKindEnum = pgEnum("service_order_item_kind", [
  "product",
  "service",
]);

export const serviceOrderItemApprovalStatusEnum = pgEnum(
  "service_order_item_approval_status",
  ["pre_approved", "pending_customer", "approved", "rejected"],
);

export const serviceOrderItems = pgTable(
  "service_order_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    serviceOrderId: uuid("service_order_id")
      .notNull()
      .references(() => serviceOrders.id, { onDelete: "cascade" }),
    itemKind: serviceOrderItemKindEnum("item_kind").notNull(),
    productId: uuid("product_id").references(() => products.id, { onDelete: "restrict" }),
    serviceCatalogId: uuid("service_catalog_id").references(() => serviceCatalog.id, {
      onDelete: "restrict",
    }),
    assetUnitId: uuid("asset_unit_id").references(() => assetUnits.id, {
      onDelete: "set null",
    }),
    stockLocationId: uuid("stock_location_id").references(() => stockLocations.id, {
      onDelete: "set null",
    }),
    description: varchar("description", { length: 200 }).notNull(),
    unit: varchar("unit", { length: 12 }).notNull().default("UN"),
    quantity: numeric("quantity", { precision: 15, scale: 4 }).notNull(),
    unitPrice: numeric("unit_price", { precision: 15, scale: 4 }).notNull().default("0"),
    unitCost: numeric("unit_cost", { precision: 15, scale: 4 }).notNull().default("0"),
    discount: numeric("discount", { precision: 12, scale: 2 }).notNull().default("0.00"),
    totalPrice: numeric("total_price", { precision: 12, scale: 2 }).notNull().default("0.00"),
    serialNumbers: text("serial_numbers")
      .array()
      .notNull()
      .default(sql`ARRAY[]::text[]`),
    billingMode: serviceOrderBillingModeEnum("billing_mode")
      .notNull()
      .default("billable_now"),
    approvalStatus: serviceOrderItemApprovalStatusEnum("approval_status")
      .notNull()
      .default("pre_approved"),
    stockDeductedAt: timestamp("stock_deducted_at", { mode: "date", withTimezone: true }),
    salesOrderId: uuid("sales_order_id").references(() => salesOrders.id, {
      onDelete: "set null",
    }),
    receivableId: uuid("receivable_id").references(() => accountsReceivable.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { mode: "date" }).notNull().defaultNow(),
  },
  (table) => [
    index("service_order_items_company_id_idx").on(table.companyId),
    index("service_order_items_service_order_id_idx").on(table.serviceOrderId),
  ],
);
