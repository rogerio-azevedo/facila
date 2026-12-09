import { index, pgEnum, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";

import { users } from "./auth";
import { companies } from "./companies";

export const mobilePlatformEnum = pgEnum("mobile_platform", ["ios", "android", "web"]);

export const mobileSessions = pgTable(
  "mobile_sessions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    deviceName: text("device_name"),
    platform: mobilePlatformEnum("platform").notNull().default("android"),
    appVersion: text("app_version"),
    refreshTokenHash: text("refresh_token_hash").notNull(),
    expoPushToken: text("expo_push_token"),
    lastSyncAt: timestamp("last_sync_at", { mode: "date" }),
    lastUsedAt: timestamp("last_used_at", { mode: "date" }).notNull().defaultNow(),
    expiresAt: timestamp("expires_at", { mode: "date" }).notNull(),
    revokedAt: timestamp("revoked_at", { mode: "date" }),
    createdAt: timestamp("created_at", { mode: "date" }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("mobile_sessions_refresh_hash_uidx").on(table.refreshTokenHash),
    index("mobile_sessions_user_company_idx").on(table.userId, table.companyId),
  ],
);
