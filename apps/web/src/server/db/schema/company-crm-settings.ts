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
    proposalEmailSubjectTemplate: varchar("proposal_email_subject_template", { length: 240 })
      .notNull()
      .default("Proposta / Orçamento {{proposta}} — {{empresa}}"),
    proposalEmailBodyTemplate: text("proposal_email_body_template")
      .notNull()
      .default(
        "Olá {{contato}},\n\nSegue nossa proposta / orçamento {{proposta}} preparada pela {{empresa}}.\nVocê pode visualizar todos os detalhes e aprovar diretamente pelo botão abaixo.\n\nQualquer dúvida, estou à disposição!",
      ),
    autoMoveStageOnProposalSent: boolean("auto_move_stage_on_proposal_sent")
      .notNull()
      .default(true),
    notifyOwnerOnProposalEvents: boolean("notify_owner_on_proposal_events")
      .notNull()
      .default(true),
    allowSalesViewMargin: boolean("allow_sales_view_margin").notNull().default(false),
    timezone: varchar("timezone", { length: 64 }).notNull().default("America/Sao_Paulo"),
    updatedByUserId: text("updated_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { mode: "date" }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { mode: "date" }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex("company_crm_settings_company_uidx").on(table.companyId)],
);
