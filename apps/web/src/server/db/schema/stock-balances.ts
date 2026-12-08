import { index, numeric, pgTable, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";

import { companies } from "./companies";
import { products } from "./products";
import { stockLocations } from "./stock-locations";

export const stockBalances = pgTable(
  "stock_balances",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    locationId: uuid("location_id")
      .notNull()
      .references(() => stockLocations.id, { onDelete: "cascade" }),
    quantity: numeric("quantity", { precision: 15, scale: 4 }).notNull().default("0"),
    reservedQuantity: numeric("reserved_quantity", { precision: 15, scale: 4 })
      .notNull()
      .default("0"),
    updatedAt: timestamp("updated_at", { mode: "date" }).notNull().defaultNow(),
  },
  (table) => [
    index("stock_balances_company_id_idx").on(table.companyId),
    index("stock_balances_location_id_idx").on(table.locationId),
    uniqueIndex("stock_balances_company_product_location_uidx").on(
      table.companyId,
      table.productId,
      table.locationId,
    ),
  ],
);
