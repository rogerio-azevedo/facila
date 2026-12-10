import {
  boolean,
  integer,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

import { users } from "./auth";
import { companies } from "./companies";

export const companyCrmSettings = pgTable(
  "company_crm_settings",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    enabled: boolean("enabled").notNull().default(true),
    allowSalesCreateClient: boolean("allow_sales_create_client").notNull().default(true),
    allowSalesViewTeamAnalytics: boolean("allow_sales_view_team_analytics")
      .notNull()
      .default(false),
    defaultFirstResponseSlaMinutes: integer("default_first_response_sla_minutes")
      .notNull()
      .default(120),
    inactiveClientDays: integer("inactive_client_days").notNull().default(90),
    proposalValidDaysDefault: integer("proposal_valid_days_default").notNull().default(7),
    whatsappDefaultTemplate: text("whatsapp_default_template")
      .notNull()
      .default("Olá {{contato}}, aqui é {{vendedor}} da {{empresa}}. Tudo bem?"),
    proposalTermsDefault: text("proposal_terms_default"),
    timezone: varchar("timezone", { length: 64 }).notNull().default("America/Sao_Paulo"),
    updatedByUserId: text("updated_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { mode: "date" }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { mode: "date" }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex("company_crm_settings_company_uidx").on(table.companyId)],
);
