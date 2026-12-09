import {
  boolean,
  index,
  integer,
  numeric,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

import { users } from "./auth";
import { companies } from "./companies";

export const companyRoleEnum = pgEnum("company_role", ["admin", "member", "sales", "technician"]);
export const companyMemberStatusEnum = pgEnum("company_member_status", ["active", "suspended"]);

export type CompanyMemberStatus = "active" | "suspended";

export const companyMembers = pgTable(
  "company_members",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: companyRoleEnum("role").notNull(),
    status: companyMemberStatusEnum("status").notNull().default("active"),
    suspendedAt: timestamp("suspended_at", { mode: "date" }),
    suspendedByUserId: text("suspended_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    suspendedReason: text("suspended_reason"),
    reactivatedAt: timestamp("reactivated_at", { mode: "date" }),
    phone: text("phone"),
    hourlyCost: numeric("hourly_cost", { precision: 10, scale: 2 }),
    isActiveFieldTech: boolean("is_active_field_tech").notNull().default(false),
    accessVersion: integer("access_version").notNull().default(1),
    createdAt: timestamp("created_at", { mode: "date" }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { mode: "date" }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("company_members_company_user_idx").on(table.companyId, table.userId),
    index("company_members_company_status_role_idx").on(table.companyId, table.status, table.role),
  ],
);
