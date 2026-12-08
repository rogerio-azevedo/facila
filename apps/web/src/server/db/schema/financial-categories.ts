import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  check,
  index,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { users } from "./auth";
import { companies } from "./companies";

export const financialCategories = pgTable(
  "financial_categories",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    parentId: uuid("parent_id").references((): AnyPgColumn => financialCategories.id, {
      onDelete: "set null",
    }),
    code: varchar("code", { length: 32 }),
    name: text("name").notNull(),
    type: varchar("type", { length: 16 }).notNull(),
    dreGroup: varchar("dre_group", { length: 32 }).notNull().default("operating_expense"),
    systemRole: varchar("system_role", { length: 32 }),
    status: varchar("status", { length: 24 }).notNull().default("active"),
    archivedAt: timestamp("archived_at", { mode: "date", withTimezone: true }),
    createdByUserId: text("created_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { mode: "date" }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { mode: "date" }).notNull().defaultNow(),
  },
  (table) => [
    unique("financial_categories_company_id_id_unique").on(table.companyId, table.id),
    uniqueIndex("financial_categories_company_system_role_uidx")
      .on(table.companyId, table.systemRole)
      .where(sql`${table.systemRole} IS NOT NULL AND ${table.archivedAt} IS NULL`),
    index("financial_categories_company_type_idx").on(table.companyId, table.type, table.status),
    index("financial_categories_parent_idx").on(table.parentId),
    check("financial_categories_type_check", sql`${table.type} IN ('income', 'expense')`),
    check(
      "financial_categories_dre_group_check",
      sql`${table.dreGroup} IN ('gross_revenue', 'deductions', 'direct_cost', 'operating_expense', 'financial_result', 'taxes', 'distribution')`,
    ),
    check(
      "financial_categories_system_role_check",
      sql`${table.systemRole} IS NULL OR ${table.systemRole} IN ('default_service_revenue', 'default_interest_income', 'default_bank_fee', 'default_tax_expense')`,
    ),
    check("financial_categories_status_check", sql`${table.status} IN ('active', 'archived')`),
  ],
);
