import { index, pgEnum, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { companies } from "./companies";

export const proxyCertificateHolderTypeEnum = pgEnum("proxy_certificate_holder_type", [
  "cpf",
  "cnpj",
]);

export const proxyCertificateStatusEnum = pgEnum("proxy_certificate_status", [
  "active",
  "inactive",
]);

export const proxyCertificates = pgTable(
  "proxy_certificates",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    label: text("label").notNull(),
    holderType: proxyCertificateHolderTypeEnum("holder_type").notNull(),
    holderDocument: text("holder_document").notNull(),
    holderName: text("holder_name").notNull(),
    certificateFileKey: text("certificate_file_key").notNull(),
    certificateFileName: text("certificate_file_name").notNull(),
    certificateUploadedAt: timestamp("certificate_uploaded_at", { mode: "date" }).notNull(),
    certificateExpiresAt: timestamp("certificate_expires_at", { mode: "date" }).notNull(),
    certificateSubjectCn: text("certificate_subject_cn").notNull(),
    certificatePasswordCiphertext: text("certificate_password_ciphertext").notNull(),
    status: proxyCertificateStatusEnum("status").notNull().default("active"),
    createdAt: timestamp("created_at", { mode: "date" }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { mode: "date" }).notNull().defaultNow(),
  },
  (table) => [
    index("proxy_certificates_company_id_idx").on(table.companyId),
    uniqueIndex("proxy_certificates_company_doc_idx").on(table.companyId, table.holderDocument),
  ],
);
