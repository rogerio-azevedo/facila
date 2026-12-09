import {
  boolean,
  index,
  integer,
  numeric,
  pgTable,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

import { companies } from "./companies";
import { issuerEnvironmentEnum, issuers } from "./issuers";

export const issuerNfeSettings = pgTable(
  "issuer_nfe_settings",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    issuerId: uuid("issuer_id")
      .notNull()
      .references(() => issuers.id, { onDelete: "cascade" }),
    enabled: boolean("enabled").notNull().default(false),
    /** 1 = Simples Nacional, 2 = Simples Excesso Sublimite, 3 = Regime Normal, 4 = MEI */
    crt: smallint("crt").notNull().default(1),
    nfeEnvironment: issuerEnvironmentEnum("nfe_environment")
      .notNull()
      .default("homologacao"),
    defaultSeries: integer("default_series").notNull().default(1),
    defaultNatOp: varchar("default_nat_op", { length: 60 })
      .notNull()
      .default("Venda de mercadoria"),
    defaultCsosn: varchar("default_csosn", { length: 3 }).notNull().default("102"),
    defaultIcmsCst: varchar("default_icms_cst", { length: 2 }).notNull().default("00"),
    defaultOrigin: smallint("default_origin").notNull().default(0),
    pCredSn: numeric("p_cred_sn", { precision: 7, scale: 4 }).notNull().default("0"),
    defaultPisCst: varchar("default_pis_cst", { length: 2 }).notNull().default("49"),
    defaultCofinsCst: varchar("default_cofins_cst", { length: 2 }).notNull().default("49"),
    defaultIpiCst: varchar("default_ipi_cst", { length: 2 }).notNull().default("53"),
    defaultIpiCenq: varchar("default_ipi_cenq", { length: 3 }).notNull().default("999"),
    respTecCnpj: varchar("resp_tec_cnpj", { length: 14 }),
    respTecContact: varchar("resp_tec_contact", { length: 60 }),
    respTecEmail: varchar("resp_tec_email", { length: 60 }),
    respTecPhone: varchar("resp_tec_phone", { length: 14 }),
    ieCheckStatus: varchar("ie_check_status", { length: 32 }),
    ieCheckMessage: text("ie_check_message"),
    ieCheckedAt: timestamp("ie_checked_at", { mode: "date" }),
    createdAt: timestamp("created_at", { mode: "date" }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { mode: "date" }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("issuer_nfe_settings_issuer_uidx").on(table.issuerId),
    index("issuer_nfe_settings_company_idx").on(table.companyId),
  ],
);
