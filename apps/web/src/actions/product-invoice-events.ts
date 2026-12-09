"use server";

import { revalidatePath } from "next/cache";

import {
  productInvoiceCancelSchema,
  productInvoiceCceSchema,
} from "@/schemas/product-invoice-events";
import { ForbiddenError, requireCompanyContext } from "@/server/dal/context";
import {
  cancelProductInvoice,
  issueCorrectionLetter,
} from "@/server/nfe/emit-product-invoice";
import { can } from "@/server/policies";

export async function cancelProductInvoiceAction(
  input: unknown,
): Promise<{ ok: true; message: string } | { ok: false; error: string }> {
  try {
    const ctx = await requireCompanyContext();
    if (!can(ctx, "product-invoices:manage")) {
      throw new ForbiddenError();
    }

    const parsed = productInvoiceCancelSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? "Justificativa inválida.",
      };
    }

    const res = await cancelProductInvoice({
      companyId: ctx.companyId,
      productInvoiceId: parsed.data.productInvoiceId,
      justification: parsed.data.justification,
      userId: ctx.userId,
    });

    revalidatePath("/product-invoices");
    revalidatePath(`/product-invoices/${parsed.data.productInvoiceId}`);
    revalidatePath("/sales");

    return {
      ok: true,
      message: `NF-e cancelada na SEFAZ! [${res.cStat}] ${res.xMotivo}${res.protocol ? ` · Protocolo ${res.protocol}` : ""}`,
    };
  } catch (err) {
    if (err instanceof ForbiddenError) {
      return { ok: false, error: "Sem permissão para cancelar NF-e." };
    }
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Erro ao cancelar NF-e.",
    };
  }
}

export async function issueCorrectionLetterAction(
  input: unknown,
): Promise<{ ok: true; message: string } | { ok: false; error: string }> {
  try {
    const ctx = await requireCompanyContext();
    if (!can(ctx, "product-invoices:manage")) {
      throw new ForbiddenError();
    }

    const parsed = productInvoiceCceSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? "Texto da Carta de Correção inválido.",
      };
    }

    const res = await issueCorrectionLetter({
      companyId: ctx.companyId,
      productInvoiceId: parsed.data.productInvoiceId,
      correctionText: parsed.data.correctionText,
      userId: ctx.userId,
    });

    revalidatePath(`/product-invoices/${parsed.data.productInvoiceId}`);
    return {
      ok: true,
      message: `Carta de Correção (seq. ${res.seqNumber}) registrada na SEFAZ! [${res.cStat}] ${res.xMotivo}`,
    };
  } catch (err) {
    if (err instanceof ForbiddenError) {
      return { ok: false, error: "Sem permissão para emitir Carta de Correção." };
    }
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Erro ao enviar Carta de Correção.",
    };
  }
}
