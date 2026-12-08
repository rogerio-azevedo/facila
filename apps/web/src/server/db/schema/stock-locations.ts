import { sql } from "drizzle-orm";
import {
  boolean,
  index,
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

export const stockLocationTypeEnum = pgEnum("stock_location_type", [
  "warehouse",
  "technician_van",
  "rma",
]);

export const stockLocations = pgTable(
  "stock_locations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    name: varchar("name", { length: 120 }).notNull(),
    code: varchar("code", { length: 48 }),
    type: stockLocationTypeEnum("type").notNull().default("warehouse"),
    technicianUserId: text("technician_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    isDefault: boolean("is_default").notNull().default(false),
    active: boolean("active").notNull().default(true),
    notes: text("notes"),
    createdAt: timestamp("created_at", { mode: "date" }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { mode: "date" }).notNull().defaultNow(),
  },
  (table) => [
    index("stock_locations_company_id_idx").on(table.companyId),
    index("stock_locations_technician_user_id_idx").on(table.technicianUserId),
    uniqueIndex("stock_locations_company_default_uidx")
      .on(table.companyId)
      .where(sql`${table.isDefault} = true`),
  ],
);
