"use server";

import { listSalesOrderItems } from "@/server/dal/sales-order-items";

export async function getSalesOrderItemsAction(salesOrderId: string) {
  return listSalesOrderItems(salesOrderId);
}
