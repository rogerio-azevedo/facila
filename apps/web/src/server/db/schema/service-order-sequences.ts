import { integer, pgTable, timestamp, uuid } from "drizzle-orm/pg-core";

import { companies } from "./companies";

export const serviceOrderSequences = pgTable("service_order_sequences", {
  companyId: uuid("company_id")
    .primaryKey()
    .references(() => companies.id, { onDelete: "cascade" }),
  currentNumber: integer("current_number").notNull().default(0),
  updatedAt: timestamp("updated_at", { mode: "date" }).notNull().defaultNow(),
});
