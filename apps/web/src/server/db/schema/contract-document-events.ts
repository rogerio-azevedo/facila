import { sql } from "drizzle-orm";
import {
  check,
  index,
  jsonb,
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

export const contractDocumentEvents = pgTable(
  "contract_document_events",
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
    eventType: varchar("event_type", { length: 40 }).notNull(),
    actorType: varchar("actor_type", { length: 24 }).notNull().default("internal_user"),
    actorUserId: text("actor_user_id").references(() => users.id, { onDelete: "set null" }),
    actorLabel: varchar("actor_label", { length: 180 }),
    summary: text("summary").notNull(),
    ipAddress: varchar("ip_address", { length: 64 }),
    userAgent: text("user_agent"),
    metadataJson: jsonb("metadata_json").$type<Record<string, unknown> | null>(),
    previousEventHash: varchar("previous_event_hash", { length: 64 }),
    eventHash: varchar("event_hash", { length: 64 }).notNull(),
    occurredAt: timestamp("occurred_at", { mode: "date", withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("contract_doc_events_company_idx").on(table.companyId),
    index("contract_doc_events_document_occurred_idx").on(table.documentId, table.occurredAt),
    check(
      "contract_doc_events_actor_type_check",
      sql`${table.actorType} IN ('internal_user', 'signer', 'system')`,
    ),
  ],
);
