import {
  index,
  integer,
  numeric,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

import { companies } from "./companies";
import { financialCategories } from "./financial-categories";
import { issuerServiceProfiles } from "./issuer-service-profiles";

export const serviceCatalogStatusEnum = pgEnum("service_catalog_status", [
  "active",
  "inactive",
]);

export const serviceCatalogUnitEnum = pgEnum("service_catalog_unit", [
  "HR",
  "UN",
  "VISITA",
  "PONTO",
]);

export const serviceCatalog = pgTable(
  "service_catalog",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    status: serviceCatalogStatusEnum("status").notNull().default("active"),
    code: varchar("code", { length: 48 }).notNull(),
    name: varchar("name", { length: 140 }).notNull(),
    description: text("description"),
    unit: serviceCatalogUnitEnum("unit").notNull().default("VISITA"),
    unitPrice: numeric("unit_price", { precision: 15, scale: 2 }).notNull().default("0.00"),
    estimatedCost: numeric("estimated_cost", { precision: 15, scale: 2 })
      .notNull()
      .default("0.00"),
    estimatedDurationMinutes: integer("estimated_duration_minutes").notNull().default(60),
    issuerServiceProfileId: uuid("issuer_service_profile_id").references(
      () => issuerServiceProfiles.id,
      { onDelete: "set null" },
    ),
    defaultCategoryId: uuid("default_category_id").references(() => financialCategories.id, {
      onDelete: "set null",
    }),
    archivedAt: timestamp("archived_at", { mode: "date", withTimezone: true }),
    createdAt: timestamp("created_at", { mode: "date" }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { mode: "date" }).notNull().defaultNow(),
  },
  (table) => [
    index("service_catalog_company_id_idx").on(table.companyId),
    uniqueIndex("service_catalog_company_code_uidx").on(table.companyId, table.code),
  ],
);
