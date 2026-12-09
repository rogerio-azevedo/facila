import { boolean, integer, pgEnum, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";

import { users } from "./auth";
import { companies } from "./companies";

export const aiBillingModeEnum = pgEnum("ai_billing_mode", ["platform_included", "byok"]);

export const companyAiSettings = pgTable(
  "company_ai_settings",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    enabled: boolean("enabled").notNull().default(true),
    voiceCloseEnabled: boolean("voice_close_enabled").notNull().default(true),
    mode: aiBillingModeEnum("mode").notNull().default("platform_included"),
    provider: text("provider").notNull().default("google_gemini"),
    model: text("model").notNull().default("gemini-2.5-flash-lite"),
    encryptedApiKey: text("encrypted_api_key"),
    apiKeyLast4: text("api_key_last4"),
    monthlyIncludedQuota: integer("monthly_included_quota").notNull().default(300),
    updatedByUserId: text("updated_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { mode: "date" }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { mode: "date" }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex("company_ai_settings_company_uidx").on(table.companyId)],
);
