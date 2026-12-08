import { sql } from "drizzle-orm";
import { check, index, pgTable, text, timestamp, unique, uuid, varchar } from "drizzle-orm/pg-core";
import { companies } from "./companies";

export const costCenters = pgTable(
  "cost_centers",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    code: varchar("code", { length: 32 }),
    name: text("name").notNull(),
    status: varchar("status", { length: 24 }).notNull().default("active"),
    archivedAt: timestamp("archived_at", { mode: "date", withTimezone: true }),
    createdAt: timestamp("created_at", { mode: "date" }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { mode: "date" }).notNull().defaultNow(),
  },
  (table) => [
    unique("cost_centers_company_id_id_unique").on(table.companyId, table.id),
    index("cost_centers_company_status_idx").on(table.companyId, table.status),
    check("cost_centers_status_check", sql`${table.status} IN ('active', 'archived')`),
  ],
);
