import { z } from "zod";

export const STOCK_LOCATION_TYPES = ["warehouse", "technician_van", "rma"] as const;
export type StockLocationType = (typeof STOCK_LOCATION_TYPES)[number];
export const stockLocationTypeSchema = z.enum(STOCK_LOCATION_TYPES);

export const STOCK_MOVEMENT_TYPES = [
  "in_purchase",
  "in_return",
  "out_sale",
  "out_service_order",
  "transfer_out",
  "transfer_in",
  "adjustment",
  "rma_in",
  "rma_out",
] as const;
export type StockMovementType = (typeof STOCK_MOVEMENT_TYPES)[number];
export const stockMovementTypeSchema = z.enum(STOCK_MOVEMENT_TYPES);

export const ASSET_OWNERSHIP_TYPES = [
  "company_stock",
  "sold_to_client",
  "comodato",
  "rented",
  "client_owned",
] as const;
export type AssetOwnershipType = (typeof ASSET_OWNERSHIP_TYPES)[number];
export const assetOwnershipTypeSchema = z.enum(ASSET_OWNERSHIP_TYPES);

export const ASSET_STATUSES = [
  "in_stock",
  "with_technician",
  "installed",
  "in_maintenance",
  "rma_warranty",
  "retired",
] as const;
export type AssetStatus = (typeof ASSET_STATUSES)[number];
export const assetStatusSchema = z.enum(ASSET_STATUSES);

export const SALES_ORDER_OPERATION_TYPES = [
  "sale",
  "return",
  "comodato",
  "warranty_shipment",
  "demonstration",
] as const;
export type SalesOrderOperationType = (typeof SALES_ORDER_OPERATION_TYPES)[number];
export const salesOrderOperationTypeSchema = z.enum(SALES_ORDER_OPERATION_TYPES);

export const SALES_ORDER_STATUSES = [
  "draft",
  "confirmed",
  "invoiced",
  "canceled",
] as const;
export type SalesOrderStatus = (typeof SALES_ORDER_STATUSES)[number];
export const salesOrderStatusSchema = z.enum(SALES_ORDER_STATUSES);
