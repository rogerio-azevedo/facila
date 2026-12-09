import { sql } from "drizzle-orm";
import {
  index,
  numeric,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

import { users } from "./auth";
import { companies } from "./companies";
import { products } from "./products";
import { salesOrders } from "./sales-orders";
import { serviceOrders } from "./service-orders";
import { stockLocations } from "./stock-locations";

export const stockMovementTypeEnum = pgEnum("stock_movement_type", [
  "in_purchase",
  "in_return",
  "out_sale",
  "out_service_order",
  "transfer_out",
  "transfer_in",
  "adjustment",
  "rma_in",
  "rma_out",
]);

export const stockMovements = pgTable(
  "stock_movements",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "restrict" }),
    locationId: uuid("location_id")
      .notNull()
      .references(() => stockLocations.id, { onDelete: "restrict" }),
    counterpartyLocationId: uuid("counterparty_location_id").references(
      () => stockLocations.id,
      { onDelete: "set null" },
    ),
    movementType: stockMovementTypeEnum("movement_type").notNull(),
    quantityDelta: numeric("quantity_delta", { precision: 15, scale: 4 }).notNull(),
    balanceAfter: numeric("balance_after", { precision: 15, scale: 4 }).notNull(),
    unitCost: numeric("unit_cost", { precision: 15, scale: 4 }),
    serialNumbers: text("serial_numbers")
      .array()
      .notNull()
      .default(sql`ARRAY[]::text[]`),
    salesOrderId: uuid("sales_order_id").references(() => salesOrders.id, {
      onDelete: "set null",
    }),
    serviceOrderId: uuid("service_order_id").references(() => serviceOrders.id, {
      onDelete: "set null",
    }),
    notes: text("notes"),
    createdByUserId: text("created_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { mode: "date" }).notNull().defaultNow(),
  },
  (table) => [
    index("stock_movements_company_id_idx").on(table.companyId),
    index("stock_movements_product_location_idx").on(table.productId, table.locationId),
    index("stock_movements_sales_order_id_idx").on(table.salesOrderId),
    index("stock_movements_company_created_idx").on(table.companyId, table.createdAt),
  ],
);
