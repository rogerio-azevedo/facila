import { sql } from "drizzle-orm";
import {
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  text,
  timestamp,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

import { companies } from "./companies";
import { products } from "./products";
import { salesOrders } from "./sales-orders";

export const salesOrderItems = pgTable(
  "sales_order_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    salesOrderId: uuid("sales_order_id")
      .notNull()
      .references(() => salesOrders.id, { onDelete: "cascade" }),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "restrict" }),
    lineNumber: integer("line_number").notNull(),
    sku: varchar("sku", { length: 64 }).notNull(),
    description: varchar("description", { length: 160 }).notNull(),
    ncm: varchar("ncm", { length: 8 }),
    cest: varchar("cest", { length: 7 }),
    cfop: varchar("cfop", { length: 4 }),
    unit: varchar("unit", { length: 6 }).notNull().default("UN"),
    quantity: numeric("quantity", { precision: 15, scale: 4 }).notNull(),
    unitPrice: numeric("unit_price", { precision: 15, scale: 4 }).notNull(),
    unitCost: numeric("unit_cost", { precision: 15, scale: 4 }).notNull().default("0"),
    discount: numeric("discount", { precision: 12, scale: 2 }).notNull().default("0.00"),
    totalPrice: numeric("total_price", { precision: 12, scale: 2 }).notNull(),
    serialNumbers: text("serial_numbers")
      .array()
      .notNull()
      .default(sql`ARRAY[]::text[]`),
    fiscalSnapshot: jsonb("fiscal_snapshot").$type<Record<string, unknown> | null>(),
    createdAt: timestamp("created_at", { mode: "date" }).notNull().defaultNow(),
  },
  (table) => [
    index("sales_order_items_company_id_idx").on(table.companyId),
    index("sales_order_items_sales_order_id_idx").on(table.salesOrderId),
    index("sales_order_items_product_id_idx").on(table.productId),
  ],
);
