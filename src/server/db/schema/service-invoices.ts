import {
  index,
  integer,
  numeric,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { issuers } from "./issuers";

export const serviceInvoiceEnvironmentEnum = pgEnum("service_invoice_environment", [
  "homologacao",
  "producao",
]);

export const serviceInvoiceStatusEnum = pgEnum("service_invoice_status", [
  "pending",
  "authorized",
  "rejected",
  "canceled",
  "error",
  "pending_retry",
]);

export const serviceInvoices = pgTable(
  "service_invoices",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id").notNull(),
    issuerId: uuid("issuer_id")
      .notNull()
      .references(() => issuers.id, { onDelete: "restrict" }),
    accountReceivableId: uuid("account_receivable_id").notNull(),
    issuerServiceProfileId: uuid("issuer_service_profile_id").notNull(),
    dpsSeries: text("dps_series").notNull(),
    dpsNumber: integer("dps_number").notNull(),
    environment: serviceInvoiceEnvironmentEnum("environment").notNull(),
    layout: text("layout"),
    status: serviceInvoiceStatusEnum("status").notNull().default("pending"),
    accessKey: text("access_key"),
    dpsXmlKey: text("dps_xml_key"),
    nfseXmlKey: text("nfse_xml_key"),
    danfseKey: text("danfse_key"),
    vServ: numeric("v_serv", { precision: 12, scale: 2 }),
    vBcIss: numeric("v_bc_iss", { precision: 12, scale: 2 }),
    pAliqIss: numeric("p_aliq_iss", { precision: 6, scale: 4 }),
    vIss: numeric("v_iss", { precision: 12, scale: 2 }),
    vRetIss: numeric("v_ret_iss", { precision: 12, scale: 2 }),
    vRetIrrf: numeric("v_ret_irrf", { precision: 12, scale: 2 }),
    vRetCsll: numeric("v_ret_csll", { precision: 12, scale: 2 }),
    vRetCp: numeric("v_ret_cp", { precision: 12, scale: 2 }),
    vLiq: numeric("v_liq", { precision: 12, scale: 2 }),
    vBcIbsCbs: numeric("v_bc_ibs_cbs", { precision: 12, scale: 2 }),
    vIbsUf: numeric("v_ibs_uf", { precision: 12, scale: 2 }),
    vIbsMun: numeric("v_ibs_mun", { precision: 12, scale: 2 }),
    vCbs: numeric("v_cbs", { precision: 12, scale: 2 }),
    vCredPresIbs: numeric("v_cred_pres_ibs", { precision: 12, scale: 2 }),
    vCredPresCbs: numeric("v_cred_pres_cbs", { precision: 12, scale: 2 }),
    vDifIbsCbs: numeric("v_dif_ibs_cbs", { precision: 12, scale: 2 }),
    ibsCbsCst: text("ibs_cbs_cst"),
    cClassTrib: text("c_class_trib"),
    cIndOp: text("c_ind_op"),
    rejectionReason: text("rejection_reason"),
    canceledAt: timestamp("canceled_at", { mode: "date" }),
    cancelReason: text("cancel_reason"),
    authorizedAt: timestamp("authorized_at", { mode: "date" }),
    createdAt: timestamp("created_at", { mode: "date" }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { mode: "date" }).notNull().defaultNow(),
  },
  (table) => [
    index("service_invoices_company_id_idx").on(table.companyId),
    index("service_invoices_issuer_id_idx").on(table.issuerId),
    index("service_invoices_account_receivable_id_idx").on(table.accountReceivableId),
    index("service_invoices_access_key_idx").on(table.accessKey),
  ],
);
