import {
  date,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

import { addresses } from "./addresses";
import { assetUnits } from "./asset-units";
import { users } from "./auth";
import { clients } from "./clients";
import { companies } from "./companies";
import { contracts } from "./contracts";
import { serviceOrderTypes } from "./service-order-types";

export const serviceOrderStatusEnum = pgEnum("service_order_status", [
  "open",
  "quote_pending",
  "scheduled",
  "en_route",
  "in_progress",
  "awaiting_parts",
  "awaiting_approval",
  "completed",
  "invoiced",
  "canceled",
]);

export const serviceOrderPriorityEnum = pgEnum("service_order_priority", [
  "low",
  "normal",
  "high",
  "urgent",
]);

export const serviceOrderOriginEnum = pgEnum("service_order_origin", [
  "manual",
  "recurring_contract",
  "qr_portal",
  "webhook",
]);

export const serviceOrders = pgTable(
  "service_orders",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    orderNumber: integer("order_number").notNull(),
    code: varchar("code", { length: 24 }).notNull(),
    title: varchar("title", { length: 180 }).notNull(),
    description: text("description"),
    clientId: uuid("client_id")
      .notNull()
      .references(() => clients.id, { onDelete: "restrict" }),
    addressId: uuid("address_id").references(() => addresses.id, { onDelete: "set null" }),
    contractId: uuid("contract_id").references(() => contracts.id, { onDelete: "set null" }),
    primaryAssetUnitId: uuid("primary_asset_unit_id").references(() => assetUnits.id, {
      onDelete: "set null",
    }),
    typeId: uuid("type_id").references(() => serviceOrderTypes.id, { onDelete: "set null" }),
    assignedTechnicianId: text("assigned_technician_id").references(() => users.id, {
      onDelete: "set null",
    }),
    status: serviceOrderStatusEnum("status").notNull().default("open"),
    priority: serviceOrderPriorityEnum("priority").notNull().default("normal"),
    origin: serviceOrderOriginEnum("origin").notNull().default("manual"),
    externalRef: varchar("external_ref", { length: 120 }),
    slaResponseDueAt: timestamp("sla_response_due_at", { mode: "date", withTimezone: true }),
    slaResolutionDueAt: timestamp("sla_resolution_due_at", {
      mode: "date",
      withTimezone: true,
    }),
    scheduledStartAt: timestamp("scheduled_start_at", { mode: "date", withTimezone: true }),
    scheduledEndAt: timestamp("scheduled_end_at", { mode: "date", withTimezone: true }),
    estimatedDurationMinutes: integer("estimated_duration_minutes").notNull().default(60),
    enRouteAt: timestamp("en_route_at", { mode: "date", withTimezone: true }),
    checkedInAt: timestamp("checked_in_at", { mode: "date", withTimezone: true }),
    checkedInLat: doublePrecision("checked_in_lat"),
    checkedInLng: doublePrecision("checked_in_lng"),
    completedAt: timestamp("completed_at", { mode: "date", withTimezone: true }),
    laborMinutes: integer("labor_minutes"),
    publicToken: varchar("public_token", { length: 64 }).notNull(),
    quoteValidUntil: date("quote_valid_until", { mode: "date" }),
    quoteApprovedAt: timestamp("quote_approved_at", { mode: "date", withTimezone: true }),
    quoteApprovedByName: varchar("quote_approved_by_name", { length: 140 }),
    quoteApprovedIp: varchar("quote_approved_ip", { length: 64 }),
    quoteRejectionReason: text("quote_rejection_reason"),
    technicalReport: text("technical_report"),
    customerSummary: text("customer_summary"),
    internalNotes: text("internal_notes"),
    customerSignedAt: timestamp("customer_signed_at", { mode: "date", withTimezone: true }),
    customerSignedByName: varchar("customer_signed_by_name", { length: 140 }),
    customerSignatureDataUrl: text("customer_signature_data_url"),
    customerRating: smallint("customer_rating"),
    customerFeedback: text("customer_feedback"),
    customFields: jsonb("custom_fields").$type<Record<string, unknown> | null>(),
    reworkOfServiceOrderId: uuid("rework_of_service_order_id"),
    createdByUserId: text("created_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    archivedAt: timestamp("archived_at", { mode: "date", withTimezone: true }),
    createdAt: timestamp("created_at", { mode: "date" }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { mode: "date" }).notNull().defaultNow(),
  },
  (table) => [
    index("service_orders_company_id_idx").on(table.companyId),
    index("service_orders_client_id_idx").on(table.clientId),
    index("service_orders_technician_idx").on(table.companyId, table.assignedTechnicianId),
    index("service_orders_company_status_idx").on(table.companyId, table.status),
    index("service_orders_scheduled_start_idx").on(table.companyId, table.scheduledStartAt),
    uniqueIndex("service_orders_company_order_number_uidx").on(
      table.companyId,
      table.orderNumber,
    ),
    uniqueIndex("service_orders_public_token_uidx").on(table.publicToken),
  ],
);
