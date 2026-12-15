import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  index,
  integer,
  numeric,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { bankAccounts } from "./bank-accounts";
import { clients } from "./clients";
import { companies } from "./companies";
import { costCenters } from "./cost-centers";
import { financialCategories } from "./financial-categories";
import { issuerServiceProfiles } from "./issuer-service-profiles";
import { issuers } from "./issuers";

export const contractStatusEnum = pgEnum("contract_status", [
  "draft",
  "pending_signature",
  "pending_activation",
  "active",
  "inactive",
  "suspended",
  "ended",
]);

export const readjustmentIndexEnum = pgEnum("readjustment_index", [
  "IPCA",
  "IGPM",
  "INPC",
  "FIXED",
]);

export const contracts = pgTable(
  "contracts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    clientId: uuid("client_id")
      .notNull()
      .references(() => clients.id, { onDelete: "restrict" }),
    name: text("name").notNull(),
    description: text("description"),
    originalAmount: numeric("original_amount", { precision: 12, scale: 2 }).notNull(),
    amount: numeric("amount", { precision: 12, scale: 2 }).notNull(),
    startDate: date("start_date", { mode: "date" }).notNull(),
    endDate: date("end_date", { mode: "date" }),
    termMonths: integer("term_months"),
    dueDay: integer("due_day").notNull().default(10),
    billingCycle: varchar("billing_cycle", { length: 16 }).notNull().default("monthly"),
    autoRenew: boolean("auto_renew").notNull().default(true),
    hasPenalty: boolean("has_penalty").notNull().default(false),
    penaltyTerms: text("penalty_terms"),
    readjustmentIndex: readjustmentIndexEnum("readjustment_index"),
    readjustmentMonth: integer("readjustment_month"),
    lastReadjustedAt: date("last_readjusted_at", { mode: "date" }),
    status: contractStatusEnum("status").notNull().default("active"),
    paymentMethod: varchar("payment_method", { length: 24 }).notNull().default("boleto"),
    autoEmitNfse: boolean("auto_emit_nfse").notNull().default(true),
    autoEmitBoleto: boolean("auto_emit_boleto").notNull().default(true),
    issuerId: uuid("issuer_id").references(() => issuers.id, { onDelete: "set null" }),
    issuerServiceProfileId: uuid("issuer_service_profile_id").references(
      () => issuerServiceProfiles.id,
      { onDelete: "set null" },
    ),
    bankAccountId: uuid("bank_account_id").references(() => bankAccounts.id, {
      onDelete: "set null",
    }),
    categoryId: uuid("category_id").references(() => financialCategories.id, {
      onDelete: "set null",
    }),
    costCenterId: uuid("cost_center_id").references(() => costCenters.id, {
      onDelete: "set null",
    }),
    issRetainedOverride: boolean("iss_retained_override"),
    irrfRetainedOverride: boolean("irrf_retained_override"),
    csrfRetainedOverride: boolean("csrf_retained_override"),
    inssRetainedOverride: boolean("inss_retained_override"),
    fileKey: text("file_key"),
    fileName: text("file_name"),
    fileSize: integer("file_size"),
    fileMime: text("file_mime"),
    fileUploadedAt: timestamp("file_uploaded_at", { mode: "date" }),
    activeDocumentId: uuid("active_document_id"),
    archivedAt: timestamp("archived_at", { mode: "date", withTimezone: true }),
    createdAt: timestamp("created_at", { mode: "date" }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { mode: "date" }).notNull().defaultNow(),
  },
  (table) => [
    index("contracts_company_id_idx").on(table.companyId),
    index("contracts_client_id_idx").on(table.clientId),
    index("contracts_company_status_idx").on(table.companyId, table.status),
    check(
      "contracts_billing_cycle_check",
      sql`${table.billingCycle} IN ('monthly', 'quarterly', 'semiannual', 'annual', 'one_time')`,
    ),
    check(
      "contracts_payment_method_check",
      sql`${table.paymentMethod} IN ('pix', 'boleto', 'transfer', 'cash', 'credit_card', 'debit_card', 'other')`,
    ),
  ],
);
