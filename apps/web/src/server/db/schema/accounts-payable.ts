import { sql } from "drizzle-orm";
import {
  check,
  date,
  foreignKey,
  index,
  integer,
  numeric,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { users } from "./auth";
import { bankAccounts } from "./bank-accounts";
import { companies } from "./companies";
import { costCenters } from "./cost-centers";
import { financialCategories } from "./financial-categories";
import { suppliers } from "./suppliers";

export const accountsPayable = pgTable(
  "accounts_payable",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    supplierId: uuid("supplier_id"),
    bankAccountId: uuid("bank_account_id"),
    categoryId: uuid("category_id"),
    costCenterId: uuid("cost_center_id"),
    recurrenceGroupId: uuid("recurrence_group_id"),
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
    status: varchar("status", { length: 24 }).notNull().default("pending"),
    paymentDate: date("payment_date", { mode: "date" }),
    paymentMethod: varchar("payment_method", { length: 24 }),
    barcode: varchar("barcode", { length: 128 }),
    documentNumber: varchar("document_number", { length: 64 }),
    attachmentKey: text("attachment_key"),
    attachmentFilename: text("attachment_filename"),
    attachmentMime: varchar("attachment_mime", { length: 128 }),
    attachmentSize: integer("attachment_size"),
    attachmentUploadedAt: timestamp("attachment_uploaded_at", {
      mode: "date",
      withTimezone: true,
    }),
    notes: text("notes"),
    archivedAt: timestamp("archived_at", { mode: "date", withTimezone: true }),
    createdByUserId: text("created_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { mode: "date" }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { mode: "date" }).notNull().defaultNow(),
  },
  (table) => [
    unique("accounts_payable_company_id_id_unique").on(table.companyId, table.id),
    foreignKey({
      name: "ap_supplier_scope_fk",
      columns: [table.companyId, table.supplierId],
      foreignColumns: [suppliers.companyId, suppliers.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "ap_bank_account_scope_fk",
      columns: [table.companyId, table.bankAccountId],
      foreignColumns: [bankAccounts.companyId, bankAccounts.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "ap_category_scope_fk",
      columns: [table.companyId, table.categoryId],
      foreignColumns: [financialCategories.companyId, financialCategories.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "ap_cost_center_scope_fk",
      columns: [table.companyId, table.costCenterId],
      foreignColumns: [costCenters.companyId, costCenters.id],
    }).onDelete("restrict"),
    check(
      "ap_status_check",
      sql`${table.status} IN ('pending', 'partially_paid', 'paid', 'canceled')`,
    ),
    check(
      "ap_payment_method_check",
      sql`${table.paymentMethod} IS NULL OR ${table.paymentMethod} IN ('pix', 'boleto', 'transfer', 'cash', 'credit_card', 'debit_card', 'other')`,
    ),
    index("accounts_payable_company_due_status_idx").on(
      table.companyId,
      table.status,
      table.dueDate,
    ),
    index("accounts_payable_company_competence_idx").on(
      table.companyId,
      table.competenceDate,
    ),
    index("accounts_payable_supplier_id_idx").on(table.supplierId),
    index("accounts_payable_category_id_idx").on(table.categoryId),
    index("accounts_payable_recurrence_group_idx")
      .on(table.recurrenceGroupId)
      .where(sql`${table.recurrenceGroupId} IS NOT NULL`),
  ],
);
