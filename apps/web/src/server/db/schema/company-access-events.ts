import { boolean, index, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

import { users } from "./auth";
import { companies } from "./companies";

export type CompanyAccessEventType =
  | "invitation_created"
  | "invitation_resent"
  | "invitation_revoked"
  | "invitation_accepted"
  | "member_role_changed"
  | "member_operational_updated"
  | "member_suspended"
  | "member_reactivated"
  | "member_removed"
  | "password_reset_requested"
  | "password_changed";

export const companyAccessEvents = pgTable(
  "company_access_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    actorUserId: text("actor_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    actorLabel: text("actor_label"),
    isActingAs: boolean("is_acting_as").notNull().default(false),
    targetUserId: text("target_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    targetMemberId: uuid("target_member_id"),
    targetInvitationId: uuid("target_invitation_id"),
    targetEmail: text("target_email"),
    eventType: text("event_type").$type<CompanyAccessEventType>().notNull(),
    beforeSnapshot: jsonb("before_snapshot").$type<Record<string, unknown> | null>(),
    afterSnapshot: jsonb("after_snapshot").$type<Record<string, unknown> | null>(),
    metadata: jsonb("metadata").$type<Record<string, unknown> | null>(),
    createdAt: timestamp("created_at", { mode: "date" }).notNull().defaultNow(),
  },
  (table) => [
    index("company_access_events_company_created_idx").on(table.companyId, table.createdAt),
    index("company_access_events_company_target_user_idx").on(table.companyId, table.targetUserId),
  ],
);
