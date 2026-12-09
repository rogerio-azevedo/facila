import { sql } from "drizzle-orm";
import {
  check,
  date,
  index,
  integer,
  numeric,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

import { bankAccounts } from "./bank-accounts";
import { clients } from "./clients";
import { companies } from "./companies";
import { costCenters } from "./cost-centers";
import { financialCategories } from "./financial-categories";
import { issuers } from "./issuers";
import { serviceOrders } from "./service-orders";
import { stockLocations } from "./stock-locations";

export const salesOrderOperationTypeEnum = pgEnum("sales_order_operation_type", [
  "sale",
  "return",
  "comodato",
  "warranty_shipment",
  "demonstration",
]);

export const salesOrderStatusEnum = pgEnum("sales_order_status", [
  "draft",
  "confirmed",
  "invoiced",
  "canceled",
]);

export const salesOrders = pgTable(
  "sales_orders",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    orderNumber: integer("order_number").notNull(),
    clientId: uuid("client_id")
      .notNull()
      .references(() => clients.id, { onDelete: "restrict" }),
    issuerId: uuid("issuer_id").references(() => issuers.id, { onDelete: "set null" }),
    serviceOrderId: uuid("service_order_id").references(() => serviceOrders.id, {
      onDelete: "set null",
    }),
    stockLocationId: uuid("stock_location_id").references(() => stockLocations.id, {
      onDelete: "set null",
    }),
    operationType: salesOrderOperationTypeEnum("operation_type").notNull().default("sale"),
    natOp: varchar("nat_op", { length: 60 }).notNull().default("Venda de mercadoria"),
    status: salesOrderStatusEnum("status").notNull().default("draft"),
    freightMode: varchar("freight_mode", { length: 2 }).notNull().default("9"),
    carrierName: text("carrier_name"),
    carrierDocument: varchar("carrier_document", { length: 20 }),
    volumesCount: integer("volumes_count"),
    freightAmount: numeric("freight_amount", { precision: 12, scale: 2 })
      .notNull()
      .default("0.00"),
    insuranceAmount: numeric("insurance_amount", { precision: 12, scale: 2 })
      .notNull()
      .default("0.00"),
    discountAmount: numeric("discount_amount", { precision: 12, scale: 2 })
      .notNull()
      .default("0.00"),
    otherAmount: numeric("other_amount", { precision: 12, scale: 2 })
      .notNull()
      .default("0.00"),
    totalProductsAmount: numeric("total_products_amount", { precision: 12, scale: 2 })
      .notNull()
      .default("0.00"),
    totalOrderAmount: numeric("total_order_amount", { precision: 12, scale: 2 })
      .notNull()
      .default("0.00"),
    paymentMethod: varchar("payment_method", { length: 24 }).notNull().default("boleto"),
    installmentsCount: integer("installments_count").notNull().default(1),
    firstDueDate: date("first_due_date", { mode: "date" }),
    bankAccountId: uuid("bank_account_id").references(() => bankAccounts.id, {
      onDelete: "set null",
    }),
    categoryId: uuid("category_id").references(() => financialCategories.id, {
      onDelete: "set null",
    }),
    costCenterId: uuid("cost_center_id").references(() => costCenters.id, {
      onDelete: "set null",
    }),
    notes: text("notes"),
    additionalInfo: text("additional_info"),
    activeProductInvoiceId: uuid("active_product_invoice_id"),
    confirmedAt: timestamp("confirmed_at", { mode: "date", withTimezone: true }),
    canceledAt: timestamp("canceled_at", { mode: "date", withTimezone: true }),
    archivedAt: timestamp("archived_at", { mode: "date", withTimezone: true }),
    createdAt: timestamp("created_at", { mode: "date" }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { mode: "date" }).notNull().defaultNow(),
  },
  (table) => [
    index("sales_orders_company_id_idx").on(table.companyId),
    index("sales_orders_client_id_idx").on(table.clientId),
    index("sales_orders_company_status_idx").on(table.companyId, table.status),
    uniqueIndex("sales_orders_company_order_number_uidx").on(
      table.companyId,
      table.orderNumber,
    ),
    check(
      "sales_orders_payment_method_check",
      sql`${table.paymentMethod} IN ('pix', 'boleto', 'transfer', 'cash', 'credit_card', 'debit_card', 'other')`,
    ),
    check("sales_orders_installments_check", sql`${table.installmentsCount} >= 1`),
  ],
);
