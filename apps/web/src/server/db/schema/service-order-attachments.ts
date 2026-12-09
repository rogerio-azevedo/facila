import {
  index,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

import { users } from "./auth";
import { companies } from "./companies";
import { serviceOrderVisibilityEnum } from "./service-order-events";
import { serviceOrders } from "./service-orders";

export const serviceOrderAttachmentKindEnum = pgEnum("service_order_attachment_kind", [
  "photo_before",
  "photo_during",
  "photo_after",
  "photo_annotated",
  "voice_audio",
  "signature",
  "report_pdf",
  "document",
]);

export const serviceOrderAttachments = pgTable(
  "service_order_attachments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    serviceOrderId: uuid("service_order_id")
      .notNull()
      .references(() => serviceOrders.id, { onDelete: "cascade" }),
    kind: serviceOrderAttachmentKindEnum("kind").notNull().default("photo_after"),
    visibility: serviceOrderVisibilityEnum("visibility").notNull().default("public"),
    fileKey: text("file_key").notNull(),
    fileName: text("file_name").notNull(),
    mimeType: varchar("mime_type", { length: 120 }).notNull(),
    fileSize: integer("file_size").notNull().default(0),
    caption: text("caption"),
    uploadedByUserId: text("uploaded_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { mode: "date" }).notNull().defaultNow(),
  },
  (table) => [
    index("service_order_attachments_company_id_idx").on(table.companyId),
    index("service_order_attachments_service_order_id_idx").on(table.serviceOrderId),
  ],
);
