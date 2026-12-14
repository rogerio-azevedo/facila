import { sql } from "drizzle-orm";
import {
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

import { companies } from "./companies";
import { contractDocuments } from "./contract-documents";

export const contractSignerRoleEnum = pgEnum("contract_signer_role", [
  "contractor",
  "client",
  "legal_representative",
  "guarantor",
  "witness",
  "other",
]);

export const contractSignerStatusEnum = pgEnum("contract_signer_status", [
  "pending",
  "invited",
  "viewed",
  "otp_verified",
  "signed",
  "rejected",
]);

export type SignerGeolocation = {
  latitude: number;
  longitude: number;
  accuracyMeters?: number;
  capturedAt: string;
};

export const contractDocumentSigners = pgTable(
  "contract_document_signers",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    documentId: uuid("document_id")
      .notNull()
      .references(() => contractDocuments.id, { onDelete: "cascade" }),
    role: contractSignerRoleEnum("role").notNull().default("client"),
    roleLabel: varchar("role_label", { length: 100 }),
    name: varchar("name", { length: 180 }).notNull(),
    email: varchar("email", { length: 255 }).notNull(),
    phoneWhatsapp: varchar("phone_whatsapp", { length: 32 }),
    documentCpf: varchar("document_cpf", { length: 24 }),
    companyName: varchar("company_name", { length: 180 }),
    signOrder: integer("sign_order").notNull().default(1),
    authMethod: varchar("auth_method", { length: 24 }).notNull().default("email_otp"),
    status: contractSignerStatusEnum("status").notNull().default("pending"),
    publicToken: varchar("public_token", { length: 64 }).notNull(),
    otpHash: varchar("otp_hash", { length: 128 }),
    otpSalt: varchar("otp_salt", { length: 64 }),
    otpExpiresAt: timestamp("otp_expires_at", { mode: "date", withTimezone: true }),
    otpAttempts: integer("otp_attempts").notNull().default(0),
    otpSentAt: timestamp("otp_sent_at", { mode: "date", withTimezone: true }),
    otpVerifiedAt: timestamp("otp_verified_at", { mode: "date", withTimezone: true }),
    signatureType: varchar("signature_type", { length: 24 }),
    signatureDisplayText: varchar("signature_display_text", { length: 160 }),
    signatureImageKey: text("signature_image_key"),
    selfieImageKey: text("selfie_image_key"),
    idDocImageKey: text("id_doc_image_key"),
    consentAcceptedAt: timestamp("consent_accepted_at", { mode: "date", withTimezone: true }),
    consentVersion: varchar("consent_version", { length: 32 }),
    firstViewedAt: timestamp("first_viewed_at", { mode: "date", withTimezone: true }),
    lastViewedAt: timestamp("last_viewed_at", { mode: "date", withTimezone: true }),
    viewCount: integer("view_count").notNull().default(0),
    signedAt: timestamp("signed_at", { mode: "date", withTimezone: true }),
    signedIp: varchar("signed_ip", { length: 64 }),
    signedUserAgent: text("signed_user_agent"),
    signedGeolocationJson: jsonb("signed_geolocation_json").$type<SignerGeolocation | null>(),
    signedDocumentHashSeen: varchar("signed_document_hash_seen", { length: 64 }),
    rejectedAt: timestamp("rejected_at", { mode: "date", withTimezone: true }),
    rejectionReason: text("rejection_reason"),
    createdAt: timestamp("created_at", { mode: "date" }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { mode: "date" }).notNull().defaultNow(),
  },
  (table) => [
    index("contract_doc_signers_company_idx").on(table.companyId),
    index("contract_doc_signers_document_idx").on(table.documentId, table.signOrder),
    uniqueIndex("contract_doc_signers_public_token_uidx").on(table.publicToken),
    check(
      "contract_doc_signers_auth_method_check",
      sql`${table.authMethod} IN ('email_otp', 'email_otp_selfie', 'company_user_a1')`,
    ),
    check(
      "contract_doc_signers_sig_type_check",
      sql`${table.signatureType} IS NULL OR ${table.signatureType} IN ('drawn', 'typed', 'certificate_a1')`,
    ),
  ],
);
