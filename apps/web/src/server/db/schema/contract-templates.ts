import { sql } from "drizzle-orm";
import {
  boolean,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

import { users } from "./auth";
import { companies } from "./companies";

export const contractTemplateCategoryEnum = pgEnum("contract_template_category", [
  "service_contract",
  "comodato",
  "addendum",
  "termination",
  "sales_contract",
  "nda",
  "other",
]);

export const contractTemplateScopeEnum = pgEnum("contract_template_scope", [
  "contract",
  "proposal",
  "sales_order",
  "service_order",
  "client",
  "standalone",
]);

export type TemplateCustomFieldDef = {
  key: string;
  label: string;
  type: "text" | "textarea" | "number" | "currency" | "date" | "select";
  required?: boolean;
  placeholder?: string;
  defaultValue?: string;
  options?: string[];
};

export type TemplateDefaultSignerConfig = {
  role: "contractor" | "client" | "legal_representative" | "guarantor" | "witness" | "other";
  roleLabel?: string;
  source: "company_legal_rep" | "client_primary" | "manual";
  signOrder?: number;
};

export type TemplatePageSettings = {
  showLogo?: boolean;
  showHeader?: boolean;
  showFooter?: boolean;
  showPageNumbers?: boolean;
  headerSubtitle?: string;
  footerText?: string;
};

export type TiptapDocJson = {
  type: "doc";
  content?: Array<Record<string, unknown>>;
};

export const contractTemplates = pgTable(
  "contract_templates",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    name: varchar("name", { length: 180 }).notNull(),
    description: text("description"),
    category: contractTemplateCategoryEnum("category").notNull().default("service_contract"),
    sourceScope: contractTemplateScopeEnum("source_scope").notNull().default("contract"),
    contentJson: jsonb("content_json").$type<TiptapDocJson>().notNull(),
    customFieldsSchema: jsonb("custom_fields_schema")
      .$type<TemplateCustomFieldDef[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    defaultSignersConfig: jsonb("default_signers_config")
      .$type<TemplateDefaultSignerConfig[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    pageSettingsJson: jsonb("page_settings_json")
      .$type<TemplatePageSettings>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    version: integer("version").notNull().default(1),
    isActive: boolean("is_active").notNull().default(true),
    isStarter: boolean("is_starter").notNull().default(false),
    createdByUserId: text("created_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    archivedAt: timestamp("archived_at", { mode: "date", withTimezone: true }),
    createdAt: timestamp("created_at", { mode: "date" }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { mode: "date" }).notNull().defaultNow(),
  },
  (table) => [
    index("contract_templates_company_id_idx").on(table.companyId),
    index("contract_templates_company_category_idx").on(table.companyId, table.category),
  ],
);
