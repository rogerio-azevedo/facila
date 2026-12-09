"use server";

import { revalidatePath } from "next/cache";

import {
  productInvoiceEmitFromSalesOrderSchema,
  productInvoiceReturnSchema,
} from "@/schemas/product-invoices";
import { ForbiddenError, requireCompanyContext } from "@/server/dal/context";
import {
  discardRejectedProductInvoice,
  emitProductInvoiceFromSalesOrder,
  emitReturnProductInvoice,
  reconcileProductInvoice,
  reemitRejectedProductInvoice,
} from "@/server/nfe/emit-product-invoice";
import { can } from "@/server/policies";

export type ProductInvoiceActionResult =
  | {
      ok: true;
      invoiceId: string;
      status: string;
      number: number;
      series: number;
      cStat: string | null;
      xMotivo: string | null;
      message: string;
    }
  | { ok: false; error: string };

function revalidateNfePaths(invoiceId?: string) {
  revalidatePath("/product-invoices");
  if (invoiceId) revalidatePath(`/product-invoices/${invoiceId}`);
  revalidatePath("/sales");
  revalidatePath("/service-orders");
}

export async function emitProductInvoiceFromSalesOrderAction(
  input: unknown,
): Promise<ProductInvoiceActionResult> {
  try {
    const ctx = await requireCompanyContext();
    if (!can(ctx, "product-invoices:manage")) {
      throw new ForbiddenError();
    }

    const parsed = productInvoiceEmitFromSalesOrderSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? "Dados inválidos para emissão de NF-e.",
      };
    }

    const invoice = await emitProductInvoiceFromSalesOrder({
      companyId: ctx.companyId,
      salesOrderId: parsed.data.salesOrderId,
      issuerId: parsed.data.issuerId,
      finNfe: parsed.data.finNfe === 4 ? 4 : 1,
      referencedAccessKey: parsed.data.referencedAccessKey,
      indPres: parsed.data.indPres,
      additionalInfo: parsed.data.additionalInfo ?? null,
    });

    revalidateNfePaths(invoice.id);

    const statusMsg =
      invoice.status === "authorized"
        ? `NF-e nº ${invoice.number} autorizada pela SEFAZ! Protocolo ${invoice.protocol ?? "—"}.`
        : invoice.status === "rejected"
          ? `NF-e nº ${invoice.number} rejeitada pela SEFAZ: [${invoice.cStat ?? "—"}] ${invoice.xMotivo ?? ""}`
          : `NF-e nº ${invoice.number} enviada (${invoice.status}). ${invoice.xMotivo ?? ""}`;

    return {
      ok: true,
      invoiceId: invoice.id,
      status: invoice.status,
      number: invoice.number,
      series: invoice.series,
      cStat: invoice.cStat,
      xMotivo: invoice.xMotivo,
      message: statusMsg,
    };
  } catch (err) {
    if (err instanceof ForbiddenError) {
      return { ok: false, error: "Sem permissão para emitir NF-e." };
    }
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Erro ao emitir NF-e.",
    };
  }
}

export async function reemitRejectedProductInvoiceAction(
  productInvoiceId: string,
): Promise<ProductInvoiceActionResult> {
  try {
    const ctx = await requireCompanyContext();
    if (!can(ctx, "product-invoices:manage")) {
      throw new ForbiddenError();
    }

    const invoice = await reemitRejectedProductInvoice({
      companyId: ctx.companyId,
      productInvoiceId,
    });

    revalidateNfePaths(invoice.id);

    return {
      ok: true,
      invoiceId: invoice.id,
      status: invoice.status,
      number: invoice.number,
      series: invoice.series,
      cStat: invoice.cStat,
      xMotivo: invoice.xMotivo,
      message:
        invoice.status === "authorized"
          ? `NF-e nº ${invoice.number} autorizada no reenvio!`
          : `Retorno SEFAZ (${invoice.status}): [${invoice.cStat ?? "—"}] ${invoice.xMotivo ?? ""}`,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Erro ao reenviar NF-e.",
    };
  }
}

export async function discardRejectedProductInvoiceAction(
  productInvoiceId: string,
): Promise<{ ok: true; message: string } | { ok: false; error: string }> {
  try {
    const ctx = await requireCompanyContext();
    if (!can(ctx, "product-invoices:manage")) {
      throw new ForbiddenError();
    }

    const inv = await discardRejectedProductInvoice({
      companyId: ctx.companyId,
      productInvoiceId,
    });

    revalidateNfePaths(inv.id);
    revalidatePath("/product-invoices/number-gaps");

    return {
      ok: true,
      message: `NF-e nº ${inv.number} descartada. O número ficou disponível para inutilização na tela de Salto de Numeração.`,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Erro ao descartar NF-e.",
    };
  }
}

export async function reconcileProductInvoiceAction(
  productInvoiceId: string,
): Promise<ProductInvoiceActionResult> {
  try {
    const ctx = await requireCompanyContext();
    if (!can(ctx, "product-invoices:manage")) {
      throw new ForbiddenError();
    }

    const invoice = await reconcileProductInvoice({
      companyId: ctx.companyId,
      productInvoiceId,
    });

    revalidateNfePaths(invoice.id);

    return {
      ok: true,
      invoiceId: invoice.id,
      status: invoice.status,
      number: invoice.number,
      series: invoice.series,
      cStat: invoice.cStat,
      xMotivo: invoice.xMotivo,
      message: `Situação atualizada na SEFAZ: ${invoice.status} ([${invoice.cStat ?? "—"}] ${invoice.xMotivo ?? ""})`,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Erro ao consultar protocolo na SEFAZ.",
    };
  }
}

export async function emitReturnProductInvoiceAction(
  input: unknown,
): Promise<ProductInvoiceActionResult> {
  try {
    const ctx = await requireCompanyContext();
    if (!can(ctx, "product-invoices:manage")) {
      throw new ForbiddenError();
    }

    const parsed = productInvoiceReturnSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? "Dados inválidos para devolução.",
      };
    }

    const invoice = await emitReturnProductInvoice({
      companyId: ctx.companyId,
      originalInvoiceId: parsed.data.originalInvoiceId,
      natOp: parsed.data.natOp,
      additionalInfo: parsed.data.additionalInfo ?? null,
    });

    revalidateNfePaths(invoice.id);

    return {
      ok: true,
      invoiceId: invoice.id,
      status: invoice.status,
      number: invoice.number,
      series: invoice.series,
      cStat: invoice.cStat,
      xMotivo: invoice.xMotivo,
      message:
        invoice.status === "authorized"
          ? `NF-e de Devolução nº ${invoice.number} autorizada pela SEFAZ!`
          : `NF-e de Devolução nº ${invoice.number}: ${invoice.status} ([${invoice.cStat ?? "—"}] ${invoice.xMotivo ?? ""})`,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Erro ao emitir NF-e de devolução.",
    };
  }
}
