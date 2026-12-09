import {
  boolean,
  doublePrecision,
  index,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

import { companies } from "./companies";
import { crmAccounts } from "./crm-accounts";

export const crmGeocodeStatusEnum = pgEnum("crm_geocode_status", [
  "pending",
  "resolved",
  "approximate",
  "failed",
  "manual",
]);

export const crmLocations = pgTable(
  "crm_locations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    accountId: uuid("account_id")
      .notNull()
      .references(() => crmAccounts.id, { onDelete: "cascade" }),
    label: varchar("label", { length: 80 }).notNull().default("Visita"),
    street: text("street"),
    number: text("number"),
    complement: text("complement"),
    neighborhood: text("neighborhood"),
    city: text("city"),
    state: varchar("state", { length: 4 }),
    postalCode: varchar("postal_code", { length: 16 }),
    codMunicipioIbge: varchar("cod_municipio_ibge", { length: 16 }),
    latitude: doublePrecision("latitude"),
    longitude: doublePrecision("longitude"),
    geocodeStatus: crmGeocodeStatusEnum("geocode_status").notNull().default("pending"),
    isPrimary: boolean("is_primary").notNull().default(true),
    createdAt: timestamp("created_at", { mode: "date" }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { mode: "date" }).notNull().defaultNow(),
  },
  (table) => [
    index("crm_locations_company_id_idx").on(table.companyId),
    index("crm_locations_account_id_idx").on(table.accountId),
    index("crm_locations_company_coords_idx").on(
      table.companyId,
      table.latitude,
      table.longitude,
    ),
  ],
);
