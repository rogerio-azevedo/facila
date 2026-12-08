import { sql } from "drizzle-orm";
import {
  date,
  index,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

import { addresses } from "./addresses";
import { clients } from "./clients";
import { companies } from "./companies";
import { contracts } from "./contracts";
import { products } from "./products";
import { stockLocations } from "./stock-locations";

export const assetOwnershipTypeEnum = pgEnum("asset_ownership_type", [
  "company_stock",
  "sold_to_client",
  "comodato",
  "rented",
  "client_owned",
]);

export const assetStatusEnum = pgEnum("asset_status", [
  "in_stock",
  "with_technician",
  "installed",
  "in_maintenance",
  "rma_warranty",
  "retired",
]);

export const assetUnits = pgTable(
  "asset_units",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    productId: uuid("product_id").references(() => products.id, { onDelete: "set null" }),
    name: varchar("name", { length: 140 }).notNull(),
    brand: varchar("brand", { length: 80 }),
    modelName: varchar("model_name", { length: 80 }),
    serialNumber: varchar("serial_number", { length: 120 }),
    imeiOrMac: varchar("imei_or_mac", { length: 80 }),
    qrCodeToken: varchar("qr_code_token", { length: 64 }).notNull(),
    ownershipType: assetOwnershipTypeEnum("ownership_type").notNull().default("comodato"),
    status: assetStatusEnum("status").notNull().default("installed"),
    stockLocationId: uuid("stock_location_id").references(() => stockLocations.id, {
      onDelete: "set null",
    }),
    clientId: uuid("client_id").references(() => clients.id, { onDelete: "set null" }),
    addressId: uuid("address_id").references(() => addresses.id, { onDelete: "set null" }),
    contractId: uuid("contract_id").references(() => contracts.id, { onDelete: "set null" }),
    installedAt: date("installed_at", { mode: "date" }),
    warrantyEndsAt: date("warranty_ends_at", { mode: "date" }),
    metadata: jsonb("metadata").$type<Record<string, unknown> | null>(),
    notes: text("notes"),
    archivedAt: timestamp("archived_at", { mode: "date", withTimezone: true }),
    createdAt: timestamp("created_at", { mode: "date" }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { mode: "date" }).notNull().defaultNow(),
  },
  (table) => [
    index("asset_units_company_id_idx").on(table.companyId),
    index("asset_units_client_id_idx").on(table.clientId),
    index("asset_units_contract_id_idx").on(table.contractId),
    index("asset_units_company_status_idx").on(table.companyId, table.status),
    uniqueIndex("asset_units_qr_code_token_uidx").on(table.qrCodeToken),
    uniqueIndex("asset_units_company_serial_uidx")
      .on(table.companyId, table.serialNumber)
      .where(sql`${table.serialNumber} IS NOT NULL AND ${table.archivedAt} IS NULL`),
  ],
);
