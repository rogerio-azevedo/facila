import { sql } from "drizzle-orm";
import {
  check,
  date,
  index,
  integer,
  numeric,
  pgEnum,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { bankAccounts } from "./bank-accounts";
import { billingRuns } from "./billing-runs";
import { clients } from "./clients";
import { companies } from "./companies";
import { contracts } from "./contracts";
import { costCenters } from "./cost-centers";
import { financialCategories } from "./financial-categories";
import { issuerServiceProfiles } from "./issuer-service-profiles";
import { issuers } from "./issuers";
import { salesOrders } from "./sales-orders";
import { serviceInvoices } from "./service-invoices";
import { serviceOrders } from "./service-orders";

export const accountReceivableStatusEnum = pgEnum("account_receivable_status", [
  "pending",
  "partially_paid",
  "paid",
  "canceled",
]);

export const paymentMethodEnum = pgEnum("payment_method", [
  "pix",
  "boleto",
  "transfer",
  "cash",
  "credit_card",
  "debit_card",
  "other",
]);

export const accountReceivableNfseStatusEnum = pgEnum("account_receivable_nfse_status", [
  "none",
  "pending",
  "authorized",
  "rejected",
  "error",
  "canceled",
]);

export const accountsReceivable = pgTable(
  "accounts_receivable",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    clientId: uuid("client_id")
      .notNull()
      .references(() => clients.id, { onDelete: "restrict" }),
    contractId: uuid("contract_id").references(() => contracts.id, {
      onDelete: "restrict",
    }),
    salesOrderId: uuid("sales_order_id").references(() => salesOrders.id, {
      onDelete: "set null",
    }),
    serviceOrderId: uuid("service_order_id").references(() => serviceOrders.id, {
      onDelete: "set null",
    }),
    billingRunId: uuid("billing_run_id").references(() => billingRuns.id, {
      onDelete: "set null",
    }),
    bankAccountId: uuid("bank_account_id").references(() => bankAccounts.id, {
      onDelete: "set null",
    }),
    categoryId: uuid("category_id").references(() => financialCategories.id, {
      onDelete: "set null",
    }),
    costCenterId: uuid("cost_center_id").references(() => costCenters.id, {
      onDelete: "set null",
    }),
    origin: varchar("origin", { length: 24 }).notNull().default("manual"),
    installmentNumber: integer("installment_number"),
    installmentTotal: integer("installment_total"),
    description: text("description").notNull(),
    amount: numeric("amount", { precision: 12, scale: 2 }).notNull(),
    paidAmount: numeric("paid_amount", { precision: 12, scale: 2 }),
    interestAmount: numeric("interest_amount", { precision: 12, scale: 2 })
      .notNull()
      .default("0.00"),
    fineAmount: numeric("fine_amount", { precision: 12, scale: 2 })
      .notNull()
      .default("0.00"),
    discountAmount: numeric("discount_amount", { precision: 12, scale: 2 })
      .notNull()
      .default("0.00"),
    competenceDate: date("competence_date", { mode: "date" }).notNull(),
    issueDate: date("issue_date", { mode: "date" }).notNull(),
    dueDate: date("due_date", { mode: "date" }).notNull(),
    status: accountReceivableStatusEnum("status").notNull().default("pending"),
    paymentDate: date("payment_date", { mode: "date" }),
    paymentMethod: paymentMethodEnum("payment_method"),
    notes: text("notes"),
    issuerId: uuid("issuer_id").references(() => issuers.id, { onDelete: "set null" }),
    issuerServiceProfileId: uuid("issuer_service_profile_id").references(
      () => issuerServiceProfiles.id,
      { onDelete: "set null" },
    ),
    unconditionalDiscount: numeric("unconditional_discount", { precision: 12, scale: 2 })
      .notNull()
      .default("0"),
    serviceLocationIbge: text("service_location_ibge"),
    withheldTotal: numeric("withheld_total", { precision: 12, scale: 2 }),
    splitIbsCbsAmount: numeric("split_ibs_cbs_amount", { precision: 12, scale: 2 }),
    nfseStatus: accountReceivableNfseStatusEnum("nfse_status").notNull().default("none"),
    nfseRejectionReason: text("nfse_rejection_reason"),
    activeServiceInvoiceId: uuid("active_service_invoice_id").references(
      () => serviceInvoices.id,
      { onDelete: "set null" },
    ),
    activeProductInvoiceId: uuid("active_product_invoice_id"),
    nossoNumero: varchar("nosso_numero", { length: 64 }),
    boletoProvider: varchar("boleto_provider", { length: 24 }),
    boletoExternalId: varchar("boleto_external_id", { length: 128 }),
    linhaDigitavel: varchar("linha_digitavel", { length: 128 }),
    codigoBarras: varchar("codigo_barras", { length: 128 }),
    pixCopyPaste: text("pix_copy_paste"),
    pixTxid: varchar("pix_txid", { length: 128 }),
    boletoPdfKey: text("boleto_pdf_key"),
    boletoFilename: text("boleto_filename"),
    boletoGeneratedAt: timestamp("boleto_generated_at", { mode: "date", withTimezone: true }),
    publicPaymentToken: varchar("public_payment_token", { length: 64 }),
    billingDocumentsSentAt: timestamp("billing_documents_sent_at", {
      mode: "date",
      withTimezone: true,
    }),
    archivedAt: timestamp("archived_at", { mode: "date", withTimezone: true }),
    createdAt: timestamp("created_at", { mode: "date" }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { mode: "date" }).notNull().defaultNow(),
  },
  (table) => [
    unique("accounts_receivable_company_id_id_unique").on(table.companyId, table.id),
    index("accounts_receivable_company_id_idx").on(table.companyId),
    index("accounts_receivable_client_id_idx").on(table.clientId),
    index("accounts_receivable_contract_id_idx").on(table.contractId),
    index("accounts_receivable_sales_order_id_idx").on(table.salesOrderId),
    index("accounts_receivable_billing_run_id_idx").on(table.billingRunId),
    index("accounts_receivable_bank_account_id_idx").on(table.bankAccountId),
    index("accounts_receivable_company_competence_idx").on(
      table.companyId,
      table.competenceDate,
    ),
    index("accounts_receivable_company_status_idx").on(table.companyId, table.status),
    index("accounts_receivable_company_due_status_idx").on(
      table.companyId,
      table.status,
      table.dueDate,
    ),
    uniqueIndex("accounts_receivable_contract_competence_uidx")
      .on(table.contractId, table.competenceDate)
      .where(
        sql`${table.contractId} IS NOT NULL AND ${table.origin} = 'batch_billing' AND ${table.status} <> 'canceled' AND ${table.archivedAt} IS NULL`,
      ),
    uniqueIndex("accounts_receivable_public_payment_token_uidx")
      .on(table.publicPaymentToken)
      .where(sql`${table.publicPaymentToken} IS NOT NULL`),
    index("accounts_receivable_boleto_external_id_idx")
      .on(table.boletoExternalId)
      .where(sql`${table.boletoExternalId} IS NOT NULL`),
    check(
      "ar_origin_check",
      sql`${table.origin} IN ('batch_billing', 'manual', 'sales_order', 'service_order')`,
    ),
    check(
      "ar_boleto_provider_check",
      sql`${table.boletoProvider} IS NULL OR ${table.boletoProvider} IN ('inter', 'manual')`,
    ),
  ],
);
