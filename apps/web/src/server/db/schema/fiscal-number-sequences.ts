import {
  integer,
  pgTable,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

import { companies } from "./companies";
import { issuerEnvironmentEnum, issuers } from "./issuers";

export const fiscalNumberSequences = pgTable(
  "fiscal_number_sequences",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    issuerId: uuid("issuer_id")
      .notNull()
      .references(() => issuers.id, { onDelete: "cascade" }),
    environment: issuerEnvironmentEnum("environment").notNull().default("homologacao"),
    model: varchar("model", { length: 2 }).notNull().default("55"),
    series: integer("series").notNull().default(1),
    currentNumber: integer("current_number").notNull().default(0),
    updatedAt: timestamp("updated_at", { mode: "date" }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("fiscal_number_sequences_scope_uidx").on(
      table.issuerId,
      table.environment,
      table.model,
      table.series,
    ),
  ],
);
