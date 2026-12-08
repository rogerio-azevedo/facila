import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  foreignKey,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { bankAccounts } from "./bank-accounts";
import { companies } from "./companies";
import { costCenters } from "./cost-centers";
import { financialCategories } from "./financial-categories";
import { suppliers } from "./suppliers";

export const bankReconciliationRules = pgTable(
  "bank_reconciliation_rules",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    bankAccountId: uuid("bank_account_id"),
    matchText: text("match_text").notNull(),
    direction: varchar("direction", { length: 16 }).notNull(),
    categoryId: uuid("category_id"),
    costCenterId: uuid("cost_center_id"),
    supplierId: uuid("supplier_id"),
    autoApply: boolean("auto_apply").notNull().default(false),
    priority: integer("priority").notNull().default(100),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { mode: "date" }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { mode: "date" }).notNull().defaultNow(),
  },
  (table) => [
    foreignKey({
      name: "brr_bank_account_scope_fk",
      columns: [table.companyId, table.bankAccountId],
      foreignColumns: [bankAccounts.companyId, bankAccounts.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "brr_category_scope_fk",
      columns: [table.companyId, table.categoryId],
      foreignColumns: [financialCategories.companyId, financialCategories.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "brr_cost_center_scope_fk",
      columns: [table.companyId, table.costCenterId],
      foreignColumns: [costCenters.companyId, costCenters.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "brr_supplier_scope_fk",
      columns: [table.companyId, table.supplierId],
      foreignColumns: [suppliers.companyId, suppliers.id],
    }).onDelete("restrict"),
    index("brr_company_active_priority_idx").on(
      table.companyId,
      table.isActive,
      table.priority,
    ),
    check("brr_direction_check", sql`${table.direction} IN ('credit', 'debit')`),
  ],
);
