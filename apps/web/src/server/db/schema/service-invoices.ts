import {
  index,
  integer,
  numeric,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";
import { accountsReceivable } from "./accounts-receivable";
import { users } from "./auth";
import { companies } from "./companies";
import { issuerServiceProfiles } from "./issuer-service-profiles";
import { issuers } from "./issuers";
import { proxyCertificates } from "./proxy-certificates";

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
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    issuerId: uuid("issuer_id")
      .notNull()
      .references(() => issuers.id, { onDelete: "restrict" }),
    signedByIssuerId: uuid("signed_by_issuer_id").references(() => issuers.id, {
      onDelete: "set null",
    }),
    signedByProxyCertificateId: uuid("signed_by_proxy_certificate_id").references(
      () => proxyCertificates.id,
      { onDelete: "set null" },
    ),
    emittedByUserId: text("emitted_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    accountReceivableId: uuid("account_receivable_id")
      .notNull()
      .references((): AnyPgColumn => accountsReceivable.id, { onDelete: "restrict" }),
    issuerServiceProfileId: uuid("issuer_service_profile_id").references(
      () => issuerServiceProfiles.id,
      { onDelete: "set null" },
    ),
    dpsSeries: text("dps_series").notNull(),
    dpsNumber: integer("dps_number").notNull(),
    dpsId: text("dps_id"),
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
    index("service_invoices_dps_id_idx").on(table.dpsId),
    index("service_invoices_signed_by_issuer_id_idx").on(table.signedByIssuerId),
    index("service_invoices_signed_by_proxy_certificate_id_idx").on(
      table.signedByProxyCertificateId,
    ),
  ],
);
