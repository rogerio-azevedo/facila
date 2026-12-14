import { sql } from "drizzle-orm";
import {
  boolean,
  integer,
  pgTable,
  text,
  timestamp,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

import { users } from "./auth";
import { companies } from "./companies";
import { issuers } from "./issuers";

export const companyContractSettings = pgTable("company_contract_settings", {
  companyId: uuid("company_id")
    .primaryKey()
    .references(() => companies.id, { onDelete: "cascade" }),
  codePrefix: varchar("code_prefix", { length: 16 }).notNull().default("CTR"),
  nextDocumentNumber: integer("next_document_number").notNull().default(1),
  defaultForumCity: varchar("default_forum_city", { length: 120 }),
  defaultForumState: varchar("default_forum_state", { length: 2 }),
  legalRepName: varchar("legal_rep_name", { length: 160 }),
  legalRepCpf: varchar("legal_rep_cpf", { length: 24 }),
  legalRepRole: varchar("legal_rep_role", { length: 100 }),
  legalRepEmail: varchar("legal_rep_email", { length: 255 }),
  defaultPadesIssuerId: uuid("default_pades_issuer_id").references(() => issuers.id, {
    onDelete: "set null",
  }),
  sealWithPlatformCertificate: boolean("seal_with_platform_certificate").notNull().default(true),
  autoActivateContractOnSign: boolean("auto_activate_contract_on_sign").notNull().default(false),
  defaultExpirationDays: integer("default_expiration_days").notNull().default(30),
  expiryAlertDays: integer("expiry_alert_days")
    .array()
    .notNull()
    .default(sql`ARRAY[60, 30, 15]::integer[]`),
  signatureReminderDays: integer("signature_reminder_days")
    .array()
    .notNull()
    .default(sql`ARRAY[3, 7]::integer[]`),
  updatedByUserId: text("updated_by_user_id").references(() => users.id, {
    onDelete: "set null",
  }),
  createdAt: timestamp("created_at", { mode: "date" }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { mode: "date" }).notNull().defaultNow(),
});
