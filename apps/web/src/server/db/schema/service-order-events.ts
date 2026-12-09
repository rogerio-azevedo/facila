import {
  index,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

import { users } from "./auth";
import { companies } from "./companies";
import { serviceOrders } from "./service-orders";

export const serviceOrderEventTypeEnum = pgEnum("service_order_event_type", [
  "status_change",
  "comment_internal",
  "comment_public",
  "quote_sent",
  "quote_approved",
  "quote_rejected",
  "checkin",
  "checkout",
  "item_added",
  "stock_moved",
  "invoiced",
  "rated",
  "signed",
]);

export const serviceOrderVisibilityEnum = pgEnum("service_order_visibility", [
  "internal",
  "public",
]);

export const serviceOrderEvents = pgTable(
  "service_order_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    serviceOrderId: uuid("service_order_id")
      .notNull()
      .references(() => serviceOrders.id, { onDelete: "cascade" }),
    eventType: serviceOrderEventTypeEnum("event_type").notNull(),
    visibility: serviceOrderVisibilityEnum("visibility").notNull().default("internal"),
    actorUserId: text("actor_user_id").references(() => users.id, { onDelete: "set null" }),
    actorLabel: varchar("actor_label", { length: 140 }),
    message: text("message").notNull(),
    payload: jsonb("payload").$type<Record<string, unknown> | null>(),
    createdAt: timestamp("created_at", { mode: "date" }).notNull().defaultNow(),
  },
  (table) => [
    index("service_order_events_company_id_idx").on(table.companyId),
    index("service_order_events_service_order_created_idx").on(
      table.serviceOrderId,
      table.createdAt,
    ),
  ],
);
