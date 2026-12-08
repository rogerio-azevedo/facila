import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";
import { bankAccounts } from "./bank-accounts";
import { companies } from "./companies";
import { municipalities } from "./municipalities";
import { proxyCertificates } from "./proxy-certificates";

export const issuerStatusEnum = pgEnum("issuer_status", ["active", "inactive"]);

export const issuerEnvironmentEnum = pgEnum("issuer_environment", ["homologacao", "producao"]);

export const issuerTaxRegimeEnum = pgEnum("issuer_tax_regime", [
  "mei",
  "simples_nacional",
  "lucro_presumido",
  "lucro_real",
]);

export const issuerPisCofinsRegimeEnum = pgEnum("issuer_pis_cofins_regime", [
  "none",
  "cumulativo",
  "nao_cumulativo",
]);

export const issuerIbsCbsRegimeEnum = pgEnum("issuer_ibs_cbs_regime", [
  "regular",
  "simples_inside",
  "simples_outside",
  "mei_exempt",
]);

export const issuerCertificateModeEnum = pgEnum("issuer_certificate_mode", [
  "own_a1",
  "delegated_issuer",
  "platform_proxy",
]);

export const issuerProxyStatusEnum = pgEnum("issuer_proxy_status", [
  "pending_grant",
  "pending_acceptance",
  "active",
  "expired",
  "revoked",
]);

export const issuers = pgTable(
  "issuers",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    legalName: text("legal_name").notNull(),
    tradeName: text("trade_name"),
    cnpj: text("cnpj").notNull(),
    municipalRegistration: text("municipal_registration"),
    stateRegistration: text("state_registration"),
    codMunicipioIbge: text("cod_municipio_ibge")
      .notNull()
      .references(() => municipalities.ibgeCode, { onDelete: "restrict" }),
    email: text("email"),
    phone: text("phone"),
    opSimpNac: text("op_simp_nac").notNull().default("1"),
    taxRegime: issuerTaxRegimeEnum("tax_regime").notNull().default("lucro_presumido"),
    pisCofinsRegime: issuerPisCofinsRegimeEnum("pis_cofins_regime").notNull().default("none"),
    ibsCbsRegime: issuerIbsCbsRegimeEnum("ibs_cbs_regime").notNull().default("regular"),
    regApTribSn: text("reg_ap_trib_sn"),
    regEspTrib: text("reg_esp_trib").notNull().default("0"),
    incentivadorCultural: boolean("incentivador_cultural").notNull().default(false),
    dpsSeries: text("dps_series").notNull().default("1"),
    nextDpsNumber: integer("next_dps_number").notNull().default(1),
    environment: issuerEnvironmentEnum("environment").notNull().default("homologacao"),
    certificateMode: issuerCertificateModeEnum("certificate_mode").notNull().default("own_a1"),
    proxyIssuerId: uuid("proxy_issuer_id").references((): AnyPgColumn => issuers.id, {
      onDelete: "restrict",
    }),
    proxyCertificateId: uuid("proxy_certificate_id").references(() => proxyCertificates.id, {
      onDelete: "restrict",
    }),
    proxyAuthorizationStatus: issuerProxyStatusEnum("proxy_authorization_status"),
    proxyAuthorizationGrantedAt: timestamp("proxy_authorization_granted_at", { mode: "date" }),
    proxyAuthorizationAcceptedAt: timestamp("proxy_authorization_accepted_at", { mode: "date" }),
    proxyAuthorizationExpiresAt: timestamp("proxy_authorization_expires_at", { mode: "date" }),
    proxyAuthorizationVerifiedAt: timestamp("proxy_authorization_verified_at", { mode: "date" }),
    proxyAuthorizationProtocol: text("proxy_authorization_protocol"),
    proxyAuthorizationNotes: text("proxy_authorization_notes"),
    certificateFileKey: text("certificate_file_key"),
    certificateFileName: text("certificate_file_name"),
    certificateUploadedAt: timestamp("certificate_uploaded_at", { mode: "date" }),
    certificateExpiresAt: timestamp("certificate_expires_at", { mode: "date" }),
    certificateSubjectCn: text("certificate_subject_cn"),
    certificatePasswordCiphertext: text("certificate_password_ciphertext"),
    defaultBankAccountId: uuid("default_bank_account_id").references(() => bankAccounts.id, {
      onDelete: "set null",
    }),
    status: issuerStatusEnum("status").notNull().default("active"),
    isDefault: boolean("is_default").notNull().default(false),
    createdAt: timestamp("created_at", { mode: "date" }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { mode: "date" }).notNull().defaultNow(),
  },
  (table) => [
    index("issuers_company_id_idx").on(table.companyId),
    uniqueIndex("issuers_company_cnpj_idx").on(table.companyId, table.cnpj),
    index("issuers_cod_municipio_ibge_idx").on(table.codMunicipioIbge),
    index("issuers_proxy_issuer_id_idx").on(table.proxyIssuerId),
    index("issuers_proxy_certificate_id_idx").on(table.proxyCertificateId),
    check(
      "issuers_proxy_not_self_check",
      sql`${table.proxyIssuerId} IS NULL OR ${table.proxyIssuerId} <> ${table.id}`,
    ),
    check(
      "issuers_proxy_target_exclusive_check",
      sql`NOT (${table.proxyIssuerId} IS NOT NULL AND ${table.proxyCertificateId} IS NOT NULL)`,
    ),
    check(
      "issuers_delegated_requires_proxy_check",
      sql`${table.certificateMode} <> 'delegated_issuer' OR ((${table.proxyIssuerId} IS NOT NULL) <> (${table.proxyCertificateId} IS NOT NULL))`,
    ),
  ],
);
