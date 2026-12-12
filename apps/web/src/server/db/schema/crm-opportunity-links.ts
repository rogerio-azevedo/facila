import {
  index,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

import { users } from "./auth";
import { companies } from "./companies";
import { crmOpportunities } from "./crm-opportunities";
import { crmProposals } from "./crm-proposals";

export const crmOpportunityLinkTargetEnum = pgEnum("crm_opportunity_link_target", [
  "sales_order",
  "contract",
  "service_order",
  "account_receivable",
]);

export const crmOpportunityLinks = pgTable(
  "crm_opportunity_links",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    opportunityId: uuid("opportunity_id")
      .notNull()
      .references(() => crmOpportunities.id, { onDelete: "cascade" }),
    targetType: crmOpportunityLinkTargetEnum("target_type").notNull(),
    targetId: uuid("target_id").notNull(),
    proposalId: uuid("proposal_id").references(() => crmProposals.id, { onDelete: "set null" }),
    createdByUserId: text("created_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { mode: "date", withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("crm_opportunity_links_company_id_idx").on(table.companyId),
    index("crm_opportunity_links_opportunity_id_idx").on(table.opportunityId),
    index("crm_opportunity_links_target_idx").on(table.companyId, table.targetType, table.targetId),
    uniqueIndex("crm_opportunity_links_unique_uidx").on(
      table.companyId,
      table.opportunityId,
      table.targetType,
      table.targetId,
    ),
  ],
);
