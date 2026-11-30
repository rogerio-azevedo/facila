import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { bankAccounts } from "./bank-accounts";
import { companies } from "./companies";
import { issuers } from "./issuers";

export const personTypeEnum = pgEnum("person_type", ["individual", "organization"]);

export const icmsTaxpayerIndicatorEnum = pgEnum("icms_taxpayer_indicator", [
  "taxpayer",
  "exempt",
  "non_taxpayer",
]);

export const clientTaxRegimeEnum = pgEnum("client_tax_regime", [
  "mei",
  "simples_nacional",
  "lucro_presumido",
  "lucro_real",
  "public_entity",
  "exempt",
]);

export const clients = pgTable(
  "clients",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    personType: personTypeEnum("person_type").notNull(),
    document: text("document").notNull(),
    legalName: text("legal_name"),
    tradeName: text("trade_name"),
    stateRegistration: text("state_registration"),
    icmsTaxpayerIndicator: icmsTaxpayerIndicatorEnum("icms_taxpayer_indicator")
      .notNull()
      .default("non_taxpayer"),
    municipalRegistration: text("municipal_registration"),
    taxRegime: clientTaxRegimeEnum("tax_regime"),
    governmentEntityType: text("government_entity_type"),
    email: text("email"),
    financialEmail: varchar("financial_email", { length: 255 }),
    billingEmails: text("billing_emails")
      .array()
      .notNull()
      .default(sql`ARRAY[]::text[]`),
    batchBillingEnabled: boolean("batch_billing_enabled").notNull().default(true),
    defaultPaymentMethod: varchar("default_payment_method", { length: 24 }),
    defaultIssuerId: uuid("default_issuer_id").references(() => issuers.id, {
      onDelete: "set null",
    }),
    defaultBankAccountId: uuid("default_bank_account_id").references(() => bankAccounts.id, {
      onDelete: "set null",
    }),
    phone: text("phone"),
    archivedAt: timestamp("archived_at", { mode: "date", withTimezone: true }),
    createdAt: timestamp("created_at", { mode: "date" }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { mode: "date" }).notNull().defaultNow(),
  },
  (table) => [
    index("clients_company_id_idx").on(table.companyId),
    uniqueIndex("clients_company_document_idx").on(table.companyId, table.document),
    check(
      "clients_default_payment_method_check",
      sql`${table.defaultPaymentMethod} IS NULL OR ${table.defaultPaymentMethod} IN ('pix', 'boleto', 'transfer', 'cash', 'credit_card', 'debit_card', 'other')`,
    ),
  ],
);
