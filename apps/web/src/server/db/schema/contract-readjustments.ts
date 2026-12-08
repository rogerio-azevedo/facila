import {
  date,
  index,
  numeric,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { users } from "./auth";
import { companies } from "./companies";
import { contracts, readjustmentIndexEnum } from "./contracts";

export const contractReadjustments = pgTable(
  "contract_readjustments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    contractId: uuid("contract_id")
      .notNull()
      .references(() => contracts.id, { onDelete: "cascade" }),
    previousAmount: numeric("previous_amount", { precision: 12, scale: 2 }).notNull(),
    newAmount: numeric("new_amount", { precision: 12, scale: 2 }).notNull(),
    percentApplied: numeric("percent_applied", { precision: 7, scale: 4 }).notNull(),
    indexUsed: readjustmentIndexEnum("index_used").notNull(),
    effectiveDate: date("effective_date", { mode: "date" }).notNull(),
    notes: text("notes"),
    appliedByUserId: text("applied_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { mode: "date" }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { mode: "date" }).notNull().defaultNow(),
  },
  (table) => [
    index("contract_readjustments_company_id_idx").on(table.companyId),
    index("contract_readjustments_contract_effective_idx").on(
      table.contractId,
      table.effectiveDate,
    ),
  ],
);
