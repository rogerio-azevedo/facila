import { sql } from "drizzle-orm";
import {
  boolean,
  foreignKey,
  integer,
  pgTable,
  text,
  timestamp,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { companies } from "./companies";
import { financialCategories } from "./financial-categories";

export const companyFinanceSettings = pgTable(
  "company_finance_settings",
  {
    companyId: uuid("company_id")
      .primaryKey()
      .references(() => companies.id, { onDelete: "cascade" }),
    billingBccEmails: text("billing_bcc_emails")
      .array()
      .notNull()
      .default(sql`ARRAY[]::text[]`),
    billingReplyTo: varchar("billing_reply_to", { length: 255 }),
    dunningEnabled: boolean("dunning_enabled").notNull().default(false),
    dunningDaysBefore: integer("dunning_days_before")
      .array()
      .notNull()
      .default(sql`ARRAY[3]::integer[]`),
    dunningDaysAfter: integer("dunning_days_after")
      .array()
      .notNull()
      .default(sql`ARRAY[3, 7, 15]::integer[]`),
    autoSendOnBatchBilling: boolean("auto_send_on_batch_billing").notNull().default(false),
    defaultRevenueCategoryId: uuid("default_revenue_category_id"),
    defaultInterestCategoryId: uuid("default_interest_category_id"),
    defaultBankFeeCategoryId: uuid("default_bank_fee_category_id"),
    createdAt: timestamp("created_at", { mode: "date" }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { mode: "date" }).notNull().defaultNow(),
  },
  (table) => [
    foreignKey({
      name: "company_finance_settings_revenue_cat_fk",
      columns: [table.companyId, table.defaultRevenueCategoryId],
      foreignColumns: [financialCategories.companyId, financialCategories.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "company_finance_settings_interest_cat_fk",
      columns: [table.companyId, table.defaultInterestCategoryId],
      foreignColumns: [financialCategories.companyId, financialCategories.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "company_finance_settings_bank_fee_cat_fk",
      columns: [table.companyId, table.defaultBankFeeCategoryId],
      foreignColumns: [financialCategories.companyId, financialCategories.id],
    }).onDelete("restrict"),
  ],
);
