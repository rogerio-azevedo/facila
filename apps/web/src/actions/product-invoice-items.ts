"use server";

import { ForbiddenError, requireCompanyContext } from "@/server/dal/context";
import {
  listProductInvoiceItems,
  type ProductInvoiceItemRecord,
} from "@/server/dal/product-invoice-items";
import { can } from "@/server/policies";

export async function getProductInvoiceItemsAction(
  productInvoiceId: string,
): Promise<ProductInvoiceItemRecord[]> {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "product-invoices:read")) {
    throw new ForbiddenError();
  }
  return listProductInvoiceItems(productInvoiceId, ctx.companyId);
}
