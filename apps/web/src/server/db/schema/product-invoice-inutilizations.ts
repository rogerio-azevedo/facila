import {
  index,
  integer,
  pgTable,
  smallint,
  text,
  timestamp,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

import { users } from "./auth";
import { companies } from "./companies";
import { issuerEnvironmentEnum, issuers } from "./issuers";
import { productInvoiceEventStatusEnum } from "./product-invoice-events";

export const productInvoiceInutilizations = pgTable(
  "product_invoice_inutilizations",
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
    year: smallint("year").notNull(),
    series: integer("series").notNull(),
    startNumber: integer("start_number").notNull(),
    endNumber: integer("end_number").notNull(),
    justification: text("justification").notNull(),
    status: productInvoiceEventStatusEnum("status").notNull().default("pending"),
    cStat: varchar("c_stat", { length: 8 }),
    xMotivo: text("x_motivo"),
    protocol: varchar("protocol", { length: 32 }),
    procInutXmlKey: text("proc_inut_xml_key"),
    createdByUserId: text("created_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { mode: "date" }).notNull().defaultNow(),
  },
  (table) => [
    index("product_invoice_inut_company_idx").on(table.companyId),
    index("product_invoice_inut_issuer_idx").on(table.issuerId, table.environment, table.series),
  ],
);
