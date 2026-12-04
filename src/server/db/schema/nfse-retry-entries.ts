import { index, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { companies } from "./companies";
import { issuers } from "./issuers";
import { serviceInvoiceEnvironmentEnum, serviceInvoices } from "./service-invoices";

export const nfseRetryEntries = pgTable(
  "nfse_retry_entries",
  {
    id: text("id").primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    issuerId: uuid("issuer_id")
      .notNull()
      .references(() => issuers.id, { onDelete: "cascade" }),
    serviceInvoiceId: uuid("service_invoice_id").references(() => serviceInvoices.id, {
      onDelete: "set null",
    }),
    environment: serviceInvoiceEnvironmentEnum("environment").notNull().default("homologacao"),
    payload: text("payload").notNull(),
    createdAt: timestamp("created_at", { mode: "date" }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { mode: "date" }).notNull().defaultNow(),
  },
  (table) => [
    index("nfse_retry_entries_updated_at_idx").on(table.updatedAt),
    index("nfse_retry_entries_company_updated_idx").on(table.companyId, table.updatedAt),
    index("nfse_retry_entries_issuer_env_idx").on(table.issuerId, table.environment),
    index("nfse_retry_entries_service_invoice_id_idx").on(table.serviceInvoiceId),
  ],
);
