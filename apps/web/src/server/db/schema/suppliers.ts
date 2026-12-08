import { sql } from "drizzle-orm";
import {
  check,
  foreignKey,
  index,
  jsonb,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { companies } from "./companies";
import { financialCategories } from "./financial-categories";

export const suppliers = pgTable(
  "suppliers",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    legalName: text("legal_name"),
    personType: varchar("person_type", { length: 16 }).notNull().default("organization"),
    document: varchar("document", { length: 32 }),
    email: varchar("email", { length: 255 }),
    phone: varchar("phone", { length: 32 }),
    defaultCategoryId: uuid("default_category_id"),
    pixKey: text("pix_key"),
    bankInfo: jsonb("bank_info"),
    notes: text("notes"),
    status: varchar("status", { length: 24 }).notNull().default("active"),
    archivedAt: timestamp("archived_at", { mode: "date", withTimezone: true }),
    createdAt: timestamp("created_at", { mode: "date" }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { mode: "date" }).notNull().defaultNow(),
  },
  (table) => [
    unique("suppliers_company_id_id_unique").on(table.companyId, table.id),
    foreignKey({
      name: "suppliers_default_category_scope_fk",
      columns: [table.companyId, table.defaultCategoryId],
      foreignColumns: [financialCategories.companyId, financialCategories.id],
    }).onDelete("restrict"),
    index("suppliers_company_status_idx").on(table.companyId, table.status),
    index("suppliers_company_document_idx").on(table.companyId, table.document),
    check(
      "suppliers_person_type_check",
      sql`${table.personType} IN ('individual', 'organization')`,
    ),
    check("suppliers_status_check", sql`${table.status} IN ('active', 'archived')`),
  ],
);
