import { integer, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

import { users } from "./auth";
import { companies } from "./companies";
import { companyRoleEnum } from "./company-members";

export const companyInvitations = pgTable("company_invitations", {
  id: uuid("id").primaryKey().defaultRandom(),
  companyId: uuid("company_id")
    .notNull()
    .references(() => companies.id, { onDelete: "cascade" }),
  email: text("email").notNull(),
  role: companyRoleEnum("role").notNull(),
  /** Coluna legada mantida nullable para compatibilidade com convites anteriores a 0026. */
  token: text("token").unique(),
  /** Hash SHA-256 do token opaco (novos convites e reemissões nunca armazenam token em claro). */
  tokenHash: text("token_hash").unique(),
  invitedByUserId: text("invited_by_user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  revokedByUserId: text("revoked_by_user_id").references(() => users.id, {
    onDelete: "set null",
  }),
  acceptedByUserId: text("accepted_by_user_id").references(() => users.id, {
    onDelete: "set null",
  }),
  resentCount: integer("resent_count").notNull().default(0),
  lastSentAt: timestamp("last_sent_at", { mode: "date" }).notNull().defaultNow(),
  expiresAt: timestamp("expires_at", { mode: "date" }).notNull(),
  acceptedAt: timestamp("accepted_at", { mode: "date" }),
  revokedAt: timestamp("revoked_at", { mode: "date" }),
  createdAt: timestamp("created_at", { mode: "date" }).notNull().defaultNow(),
});
