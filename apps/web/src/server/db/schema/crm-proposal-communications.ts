import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  pgTable,
  text,
  timestamp,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

import { users } from "./auth";
import { companies } from "./companies";
import { crmOpportunities } from "./crm-opportunities";
import { crmProposals } from "./crm-proposals";

export const crmProposalCommunications = pgTable(
  "crm_proposal_communications",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    proposalId: uuid("proposal_id")
      .notNull()
      .references(() => crmProposals.id, { onDelete: "cascade" }),
    opportunityId: uuid("opportunity_id")
      .notNull()
      .references(() => crmOpportunities.id, { onDelete: "cascade" }),
    channel: varchar("channel", { length: 24 }).notNull().default("email"),
    recipient: text("recipient").notNull(),
    subject: text("subject"),
    messagePreview: text("message_preview"),
    includePdfAttachment: boolean("include_pdf_attachment").notNull().default(false),
    status: varchar("status", { length: 16 }).notNull().default("sent"),
    providerMessageId: text("provider_message_id"),
    errorMessage: text("error_message"),
    sentByUserId: text("sent_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    sentAt: timestamp("sent_at", { mode: "date", withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("crm_proposal_comms_company_sent_idx").on(table.companyId, table.sentAt),
    index("crm_proposal_comms_proposal_sent_idx").on(table.proposalId, table.sentAt),
    check(
      "crm_proposal_comms_channel_check",
      sql`${table.channel} IN ('email', 'whatsapp_link', 'public_link')`,
    ),
    check("crm_proposal_comms_status_check", sql`${table.status} IN ('sent', 'failed')`),
  ],
);
