import { sql } from "drizzle-orm";
import {
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  smallint,
  text,
  timestamp,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

import { companies } from "./companies";
import { productInvoices } from "./product-invoices";
import { products } from "./products";

export type NfeItemTaxSnapshot = {
  crt: number;
  origin: number;
  csosn: string | null;
  icmsCst: string | null;
  pCredSn: number;
  vCredIcmsSn: number;
  vBcIcms: number;
  pIcms: number;
  vIcms: number;
  pisCst: string;
  vPis: number;
  cofinsCst: string;
  vCofins: number;
  ipiCst: string | null;
  vIpi: number;
  vTotTrib: number;
};

export const productInvoiceItems = pgTable(
  "product_invoice_items",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    productInvoiceId: uuid("product_invoice_id")
      .notNull()
      .references(() => productInvoices.id, { onDelete: "cascade" }),
    productId: uuid("product_id").references(() => products.id, {
      onDelete: "set null",
    }),
    lineNumber: integer("line_number").notNull(),
    sku: varchar("sku", { length: 64 }).notNull(),
    gtin: varchar("gtin", { length: 14 }),
    description: varchar("description", { length: 120 }).notNull(),
    ncm: varchar("ncm", { length: 8 }).notNull(),
    cest: varchar("cest", { length: 7 }),
    cfop: varchar("cfop", { length: 4 }).notNull(),
    unit: varchar("unit", { length: 6 }).notNull().default("UN"),
    quantity: numeric("quantity", { precision: 15, scale: 4 }).notNull(),
    unitPrice: numeric("unit_price", { precision: 15, scale: 4 }).notNull(),
    discount: numeric("discount", { precision: 12, scale: 2 }).notNull().default("0.00"),
    freight: numeric("freight", { precision: 12, scale: 2 }).notNull().default("0.00"),
    insurance: numeric("insurance", { precision: 12, scale: 2 }).notNull().default("0.00"),
    other: numeric("other", { precision: 12, scale: 2 }).notNull().default("0.00"),
    totalPrice: numeric("total_price", { precision: 12, scale: 2 }).notNull(),
    origin: smallint("origin").notNull().default(0),
    csosn: varchar("csosn", { length: 3 }),
    icmsCst: varchar("icms_cst", { length: 2 }),
    pisCst: varchar("pis_cst", { length: 2 }).notNull().default("49"),
    cofinsCst: varchar("cofins_cst", { length: 2 }).notNull().default("49"),
    ipiCst: varchar("ipi_cst", { length: 2 }),
    serialNumbers: text("serial_numbers")
      .array()
      .notNull()
      .default(sql`ARRAY[]::text[]`),
    infAdProd: text("inf_ad_prod"),
    taxSnapshot: jsonb("tax_snapshot").$type<NfeItemTaxSnapshot | null>(),
    createdAt: timestamp("created_at", { mode: "date" }).notNull().defaultNow(),
  },
  (table) => [
    index("product_invoice_items_invoice_idx").on(table.productInvoiceId),
    index("product_invoice_items_company_idx").on(table.companyId),
  ],
);
