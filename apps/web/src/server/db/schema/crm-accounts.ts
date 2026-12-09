import { sql } from "drizzle-orm";
import {
  index,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

import { users } from "./auth";
import { clients, personTypeEnum } from "./clients";
import { companies } from "./companies";

export const crmAccounts = pgTable(
  "crm_accounts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    ownerUserId: text("owner_user_id").references(() => users.id, { onDelete: "set null" }),
    clientId: uuid("client_id").references(() => clients.id, { onDelete: "set null" }),
    name: text("name").notNull(),
    tradeName: text("trade_name"),
    personType: personTypeEnum("person_type"),
    normalizedDocument: varchar("normalized_document", { length: 20 }),
    origin: varchar("origin", { length: 48 }).notNull().default("manual"),
    segment: varchar("segment", { length: 80 }),
    phone: text("phone"),
    email: text("email"),
    website: text("website"),
    notes: text("notes"),
    archivedAt: timestamp("archived_at", { mode: "date", withTimezone: true }),
    createdAt: timestamp("created_at", { mode: "date" }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { mode: "date" }).notNull().defaultNow(),
  },
  (table) => [
    index("crm_accounts_company_id_idx").on(table.companyId),
    index("crm_accounts_company_owner_idx").on(table.companyId, table.ownerUserId),
    uniqueIndex("crm_accounts_company_client_uidx")
      .on(table.companyId, table.clientId)
      .where(sql`${table.clientId} IS NOT NULL`),
    uniqueIndex("crm_accounts_company_document_uidx")
      .on(table.companyId, table.normalizedDocument)
      .where(sql`${table.normalizedDocument} IS NOT NULL AND ${table.archivedAt} IS NULL`),
  ],
);
