import {
  boolean,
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
    role: companyRoleEnum("role").notNull().default("member"),
    phone: text("phone"),
    hourlyCost: numeric("hourly_cost", { precision: 10, scale: 2 }),
    isActiveFieldTech: boolean("is_active_field_tech").notNull().default(false),
    createdAt: timestamp("created_at", { mode: "date" }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("company_members_company_user_idx").on(table.companyId, table.userId),
  ],
);
