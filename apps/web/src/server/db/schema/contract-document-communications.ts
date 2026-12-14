import { sql } from "drizzle-orm";
import {
  check,
  index,
  pgTable,
  text,
  timestamp,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

import { users } from "./auth";
import { companies } from "./companies";
import { contractDocumentSigners } from "./contract-document-signers";
import { contractDocuments } from "./contract-documents";

export const contractDocumentCommunications = pgTable(
  "contract_document_communications",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    documentId: uuid("document_id")
      .notNull()
      .references(() => contractDocuments.id, { onDelete: "cascade" }),
    signerId: uuid("signer_id").references(() => contractDocumentSigners.id, {
      onDelete: "set null",
    }),
    channel: varchar("channel", { length: 24 }).notNull().default("email"),
    kind: varchar("kind", { length: 32 }).notNull().default("invite"),
    recipient: text("recipient").notNull(),
    subject: text("subject"),
    messagePreview: text("message_preview"),
    status: varchar("status", { length: 16 }).notNull().default("sent"),
    providerMessageId: text("provider_message_id"),
    errorMessage: text("error_message"),
    sentByUserId: text("sent_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    sentAt: timestamp("sent_at", { mode: "date", withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("contract_doc_comms_company_sent_idx").on(table.companyId, table.sentAt),
    index("contract_doc_comms_document_sent_idx").on(table.documentId, table.sentAt),
    check(
      "contract_doc_comms_channel_check",
      sql`${table.channel} IN ('email', 'whatsapp_link', 'public_link')`,
    ),
    check(
      "contract_doc_comms_kind_check",
      sql`${table.kind} IN ('invite', 'otp', 'reminder', 'signed_copy', 'canceled_notice', 'rejected_notice')`,
    ),
    check("contract_doc_comms_status_check", sql`${table.status} IN ('sent', 'failed')`),
  ],
);
