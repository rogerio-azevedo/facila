import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

import { users } from "./auth";
import { clients } from "./clients";
import { companies } from "./companies";
import { contractReadjustments } from "./contract-readjustments";
import {
  contractTemplates,
  type TemplatePageSettings,
  type TiptapDocJson,
} from "./contract-templates";
import { contracts } from "./contracts";
import { crmProposals } from "./crm-proposals";
import { salesOrders } from "./sales-orders";
import { serviceOrders } from "./service-orders";

export const contractDocumentKindEnum = pgEnum("contract_document_kind", [
  "main",
  "addendum",
  "comodato",
  "termination",
  "sales",
  "nda",
  "other",
]);

export const contractDocumentSourceEnum = pgEnum("contract_document_source", [
  "template",
  "external_pdf",
]);

export const contractDocumentStatusEnum = pgEnum("contract_document_status", [
  "draft",
  "in_review",
  "pending_signature",
  "partially_signed",
  "signed",
  "rejected",
  "expired",
  "canceled",
]);

export const contractDocuments = pgTable(
  "contract_documents",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    documentNumber: integer("document_number").notNull(),
    code: varchar("code", { length: 32 }).notNull(),
    title: varchar("title", { length: 220 }).notNull(),
    kind: contractDocumentKindEnum("kind").notNull().default("main"),
    sourceMode: contractDocumentSourceEnum("source_mode").notNull().default("template"),
    status: contractDocumentStatusEnum("status").notNull().default("draft"),
    contractId: uuid("contract_id").references(() => contracts.id, { onDelete: "set null" }),
    clientId: uuid("client_id").references(() => clients.id, { onDelete: "set null" }),
    templateId: uuid("template_id").references(() => contractTemplates.id, {
      onDelete: "set null",
    }),
    templateVersion: integer("template_version"),
    proposalId: uuid("proposal_id").references(() => crmProposals.id, { onDelete: "set null" }),
    salesOrderId: uuid("sales_order_id").references(() => salesOrders.id, { onDelete: "set null" }),
    serviceOrderId: uuid("service_order_id").references(() => serviceOrders.id, {
      onDelete: "set null",
    }),
    readjustmentId: uuid("readjustment_id").references(() => contractReadjustments.id, {
      onDelete: "set null",
    }),
    parentDocumentId: uuid("parent_document_id").references(
      (): AnyPgColumn => contractDocuments.id,
      { onDelete: "set null" },
    ),
    signingOrderMode: varchar("signing_order_mode", { length: 16 }).notNull().default("parallel"),
    signatureLevel: varchar("signature_level", { length: 24 }).notNull().default("advanced"),
    autoActivateContractOnSign: boolean("auto_activate_contract_on_sign").notNull().default(false),
    editorContentJson: jsonb("editor_content_json").$type<TiptapDocJson | null>(),
    renderedContentJson: jsonb("rendered_content_json").$type<TiptapDocJson | null>(),
    customFieldValuesJson: jsonb("custom_field_values_json")
      .$type<Record<string, string>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    contextSnapshotJson: jsonb("context_snapshot_json").$type<Record<string, unknown> | null>(),
    pageSettingsJson: jsonb("page_settings_json")
      .$type<TemplatePageSettings>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    originalFileKey: text("original_file_key"),
    originalFileName: text("original_file_name"),
    originalFileSize: integer("original_file_size"),
    originalSha256: varchar("original_sha256", { length: 64 }),
    signedFileKey: text("signed_file_key"),
    signedFileName: text("signed_file_name"),
    signedFileSize: integer("signed_file_size"),
    signedSha256: varchar("signed_sha256", { length: 64 }),
    verificationCode: varchar("verification_code", { length: 32 }).notNull(),
    padesSealed: boolean("pades_sealed").notNull().default(false),
    padesSignerCn: text("pades_signer_cn"),
    padesSealedAt: timestamp("pades_sealed_at", { mode: "date", withTimezone: true }),
    tsaProvider: varchar("tsa_provider", { length: 64 }),
    tsaTimestampedAt: timestamp("tsa_timestamped_at", { mode: "date", withTimezone: true }),
    tsaTokenBase64: text("tsa_token_base64"),
    sentAt: timestamp("sent_at", { mode: "date", withTimezone: true }),
    expiresAt: timestamp("expires_at", { mode: "date", withTimezone: true }),
    completedAt: timestamp("completed_at", { mode: "date", withTimezone: true }),
    canceledAt: timestamp("canceled_at", { mode: "date", withTimezone: true }),
    cancelReason: text("cancel_reason"),
    notes: text("notes"),
    createdByUserId: text("created_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    archivedAt: timestamp("archived_at", { mode: "date", withTimezone: true }),
    createdAt: timestamp("created_at", { mode: "date" }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { mode: "date" }).notNull().defaultNow(),
  },
  (table) => [
    index("contract_documents_company_id_idx").on(table.companyId),
    index("contract_documents_company_status_idx").on(table.companyId, table.status),
    index("contract_documents_contract_id_idx").on(table.contractId),
    index("contract_documents_client_id_idx").on(table.clientId),
    index("contract_documents_proposal_id_idx").on(table.proposalId),
    uniqueIndex("contract_documents_company_code_uidx").on(table.companyId, table.code),
    uniqueIndex("contract_documents_verification_code_uidx").on(table.verificationCode),
    check(
      "contract_documents_signing_order_check",
      sql`${table.signingOrderMode} IN ('parallel', 'sequential')`,
    ),
    check(
      "contract_documents_signature_level_check",
      sql`${table.signatureLevel} IN ('advanced', 'advanced_pades', 'qualified_icp')`,
    ),
  ],
);
