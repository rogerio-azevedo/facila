import {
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

import { clients } from "./clients";
import { companies } from "./companies";
import { issuerEnvironmentEnum, issuers } from "./issuers";
import { salesOrders } from "./sales-orders";
import { serviceOrders } from "./service-orders";

export const productInvoiceStatusEnum = pgEnum("product_invoice_status", [
  "draft",
  "queued",
  "processing",
  "authorized",
  "rejected",
  "denied",
  "retry_pending",
  "reconciliation_required",
  "manual_review",
  "cancelling",
  "cancelled",
  "discarded",
]);

export type NfeRecipientSnapshot = {
  name: string;
  document: string;
  personType: "individual" | "organization";
  indIEDest: "1" | "2" | "9";
  ie: string | null;
  email: string | null;
  phone: string | null;
  street: string;
  number: string;
  complement: string | null;
  neighborhood: string;
  city: string;
  uf: string;
  codMunicipioIbge: string;
  postalCode: string;
};

export type NfeTotalsSnapshot = {
  vProd: number;
  vDesc: number;
  vFrete: number;
  vSeg: number;
  vOutro: number;
  vIcms: number;
  vIcmsUfDest: number;
  vSt: number;
  vIpi: number;
  vPis: number;
  vCofins: number;
  vTotTrib: number;
  vNF: number;
};

export type NfeTransportSnapshot = {
  modFrete: "0" | "1" | "2" | "3" | "4" | "9";
  carrierName: string | null;
  carrierDocument: string | null;
  carrierIe: string | null;
  carrierAddress: string | null;
  carrierCity: string | null;
  carrierUf: string | null;
  volumesCount: number | null;
  volumesSpecies: string | null;
  volumesBrand: string | null;
  netWeightKg: number | null;
  grossWeightKg: number | null;
};

export type NfePaymentEntry = {
  tPag: string;
  vPag: number;
  indPag?: "0" | "1";
  xPag?: string;
};

export type NfeBillingDuplicate = {
  nDup: string;
  dVenc: string;
  vDup: number;
};

export const productInvoices = pgTable(
  "product_invoices",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    issuerId: uuid("issuer_id")
      .notNull()
      .references(() => issuers.id, { onDelete: "restrict" }),
    clientId: uuid("client_id")
      .notNull()
      .references(() => clients.id, { onDelete: "restrict" }),
    salesOrderId: uuid("sales_order_id").references(() => salesOrders.id, {
      onDelete: "set null",
    }),
    serviceOrderId: uuid("service_order_id").references(() => serviceOrders.id, {
      onDelete: "set null",
    }),
    environment: issuerEnvironmentEnum("environment").notNull().default("homologacao"),
    model: varchar("model", { length: 2 }).notNull().default("55"),
    series: integer("series").notNull().default(1),
    number: integer("number").notNull(),
    accessKey: varchar("access_key", { length: 44 }),
    cNf: varchar("c_nf", { length: 8 }),
    /** 1 = Normal, 6 = SVC-AN, 7 = SVC-RS */
    tpEmis: smallint("tp_emis").notNull().default(1),
    /** 1 = NF-e normal, 2 = complementar, 3 = ajuste, 4 = devolução */
    finNfe: smallint("fin_nfe").notNull().default(1),
    referencedAccessKey: varchar("referenced_access_key", { length: 44 }),
    natOp: varchar("nat_op", { length: 60 }).notNull().default("Venda de mercadoria"),
    /** 1 = Operação interna, 2 = Interestadual, 3 = Exterior */
    idDest: smallint("id_dest").notNull().default(1),
    indFinal: smallint("ind_final").notNull().default(1),
    indPres: smallint("ind_pres").notNull().default(1),
    issuedAt: timestamp("issued_at", { mode: "date" }).notNull().defaultNow(),
    status: productInvoiceStatusEnum("status").notNull().default("draft"),
    idempotencyKey: varchar("idempotency_key", { length: 80 }),
    transmittedAt: timestamp("transmitted_at", { mode: "date" }),
    authority: varchar("authority", { length: 16 }),
    cStat: varchar("c_stat", { length: 8 }),
    xMotivo: text("x_motivo"),
    protocol: varchar("protocol", { length: 32 }),
    receiptNumber: varchar("receipt_number", { length: 32 }),
    authorizedAt: timestamp("authorized_at", { mode: "date" }),
    canceledAt: timestamp("canceled_at", { mode: "date" }),
    reconcileAttempts: integer("reconcile_attempts").notNull().default(0),
    nextCheckAt: timestamp("next_check_at", { mode: "date" }),
    signedXmlKey: text("signed_xml_key"),
    nfeProcXmlKey: text("nfe_proc_xml_key"),
    danfePdfKey: text("danfe_pdf_key"),
    recipientSnapshot: jsonb("recipient_snapshot").$type<NfeRecipientSnapshot | null>(),
    totalsSnapshot: jsonb("totals_snapshot").$type<NfeTotalsSnapshot | null>(),
    transportSnapshot: jsonb("transport_snapshot").$type<NfeTransportSnapshot | null>(),
    paymentSnapshot: jsonb("payment_snapshot").$type<NfePaymentEntry[] | null>(),
    billingDuplicatesSnapshot: jsonb("billing_duplicates_snapshot").$type<
      NfeBillingDuplicate[] | null
    >(),
    additionalInfo: text("additional_info"),
    archivedAt: timestamp("archived_at", { mode: "date", withTimezone: true }),
    createdAt: timestamp("created_at", { mode: "date" }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { mode: "date" }).notNull().defaultNow(),
  },
  (table) => [
    index("product_invoices_company_idx").on(table.companyId),
    index("product_invoices_issuer_env_idx").on(
      table.issuerId,
      table.environment,
      table.series,
      table.number,
    ),
    index("product_invoices_status_idx").on(table.companyId, table.status),
    index("product_invoices_sales_order_idx").on(table.salesOrderId),
    index("product_invoices_service_order_idx").on(table.serviceOrderId),
    uniqueIndex("product_invoices_issuer_seq_uidx").on(
      table.issuerId,
      table.environment,
      table.model,
      table.series,
      table.number,
    ),
    uniqueIndex("product_invoices_access_key_uidx").on(table.accessKey),
  ],
);
