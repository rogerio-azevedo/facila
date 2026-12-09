import { index, integer, numeric, pgEnum, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

import { users } from "./auth";
import { companies } from "./companies";
import { aiBillingModeEnum } from "./company-ai-settings";
import { serviceOrders } from "./service-orders";

export const aiUsageFeatureEnum = pgEnum("ai_usage_feature", ["voice_close", "summary"]);
export const aiUsageStatusEnum = pgEnum("ai_usage_status", [
  "success",
  "error",
  "quota_exceeded",
]);

export const aiUsageLogs = pgTable(
  "ai_usage_logs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    userId: text("user_id").references(() => users.id, { onDelete: "set null" }),
    serviceOrderId: uuid("service_order_id").references(() => serviceOrders.id, {
      onDelete: "set null",
    }),
    feature: aiUsageFeatureEnum("feature").notNull().default("voice_close"),
    billingMode: aiBillingModeEnum("billing_mode").notNull().default("platform_included"),
    model: text("model").notNull(),
    audioDurationSeconds: integer("audio_duration_seconds"),
    inputTokens: integer("input_tokens").notNull().default(0),
    outputTokens: integer("output_tokens").notNull().default(0),
    estimatedCostUsd: numeric("estimated_cost_usd", { precision: 10, scale: 6 })
      .notNull()
      .default("0"),
    status: aiUsageStatusEnum("status").notNull().default("success"),
    errorMessage: text("error_message"),
    createdAt: timestamp("created_at", { mode: "date" }).notNull().defaultNow(),
  },
  (table) => [
    index("ai_usage_logs_company_created_idx").on(table.companyId, table.createdAt),
    index("ai_usage_logs_order_idx").on(table.serviceOrderId),
  ],
);
