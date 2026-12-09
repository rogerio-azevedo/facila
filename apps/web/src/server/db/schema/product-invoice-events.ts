import {
  index,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

import { users } from "./auth";
import { companies } from "./companies";
import { productInvoices } from "./product-invoices";

export const productInvoiceEventTypeEnum = pgEnum("product_invoice_event_type", [
  "cancellation",
  "correction_letter",
]);

export const productInvoiceEventStatusEnum = pgEnum("product_invoice_event_status", [
  "pending",
  "authorized",
  "rejected",
]);

export const productInvoiceEvents = pgTable(
  "product_invoice_events",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    productInvoiceId: uuid("product_invoice_id")
      .notNull()
      .references(() => productInvoices.id, { onDelete: "cascade" }),
    eventType: productInvoiceEventTypeEnum("event_type").notNull(),
    /** 110111 = Cancelamento, 110110 = Carta de Correção */
    tpEvento: varchar("tp_evento", { length: 6 }).notNull(),
    seqNumber: integer("seq_number").notNull().default(1),
    status: productInvoiceEventStatusEnum("status").notNull().default("pending"),
    textContent: text("text_content").notNull(),
    cStat: varchar("c_stat", { length: 8 }),
    xMotivo: text("x_motivo"),
    protocol: varchar("protocol", { length: 32 }),
    procEventoXmlKey: text("proc_evento_xml_key"),
    createdByUserId: text("created_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { mode: "date" }).notNull().defaultNow(),
  },
  (table) => [
    index("product_invoice_events_invoice_idx").on(table.productInvoiceId),
    index("product_invoice_events_company_idx").on(table.companyId),
  ],
);
