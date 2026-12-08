import {
  boolean,
  index,
  integer,
  numeric,
  pgEnum,
  pgTable,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

import { companies } from "./companies";
import { financialCategories } from "./financial-categories";

export const productStatusEnum = pgEnum("product_status", ["active", "inactive"]);

export const products = pgTable(
  "products",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    status: productStatusEnum("status").notNull().default("active"),
    sku: varchar("sku", { length: 64 }).notNull(),
    name: varchar("name", { length: 120 }).notNull(),
    description: text("description"),
    brand: varchar("brand", { length: 80 }),
    modelName: varchar("model_name", { length: 80 }),
    gtin: varchar("gtin", { length: 14 }),
    unit: varchar("unit", { length: 6 }).notNull().default("UN"),
    unitPrice: numeric("unit_price", { precision: 15, scale: 4 }).notNull().default("0"),
    costPrice: numeric("cost_price", { precision: 15, scale: 4 }).notNull().default("0"),
    netWeightKg: numeric("net_weight_kg", { precision: 12, scale: 3 }),
    grossWeightKg: numeric("gross_weight_kg", { precision: 12, scale: 3 }),
    tracksSerialNumber: boolean("tracks_serial_number").notNull().default(false),
    warrantyMonths: integer("warranty_months").notNull().default(0),
    minStockQty: numeric("min_stock_qty", { precision: 15, scale: 4 }).notNull().default("0"),
    // Perfil fiscal NF-e (100% alinhado ao Doc 06)
    ncm: varchar("ncm", { length: 8 }),
    cest: varchar("cest", { length: 7 }),
    origin: smallint("origin").notNull().default(0),
    cfopInternal: varchar("cfop_internal", { length: 4 }),
    cfopInterstate: varchar("cfop_interstate", { length: 4 }),
    csosn: varchar("csosn", { length: 3 }),
    icmsCst: varchar("icms_cst", { length: 2 }),
    icmsRate: numeric("icms_rate", { precision: 6, scale: 4 }),
    icmsReductionPercent: numeric("icms_reduction_percent", { precision: 6, scale: 4 }),
    ipiCst: varchar("ipi_cst", { length: 2 }),
    ipiRate: numeric("ipi_rate", { precision: 6, scale: 4 }),
    ipiCenq: varchar("ipi_cenq", { length: 3 }),
    pisCst: varchar("pis_cst", { length: 2 }),
    cofinsCst: varchar("cofins_cst", { length: 2 }),
    ibsCbsCst: varchar("ibs_cbs_cst", { length: 3 }),
    cClassTrib: varchar("c_class_trib", { length: 10 }),
    defaultCategoryId: uuid("default_category_id").references(() => financialCategories.id, {
      onDelete: "set null",
    }),
    archivedAt: timestamp("archived_at", { mode: "date", withTimezone: true }),
    createdAt: timestamp("created_at", { mode: "date" }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { mode: "date" }).notNull().defaultNow(),
  },
  (table) => [
    index("products_company_id_idx").on(table.companyId),
    index("products_company_status_idx").on(table.companyId, table.status),
    uniqueIndex("products_company_sku_uidx").on(table.companyId, table.sku),
  ],
);
