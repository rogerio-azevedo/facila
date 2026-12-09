"use server";

import { revalidatePath } from "next/cache";

import { productInvoiceInutilizationSchema } from "@/schemas/product-invoice-inutilizations";
import { ForbiddenError, requireCompanyContext } from "@/server/dal/context";
import { inutilizeProductInvoiceRange } from "@/server/nfe/emit-product-invoice";
import { can } from "@/server/policies";

export async function inutilizeProductInvoiceRangeAction(
  input: unknown,
): Promise<{ ok: true; message: string } | { ok: false; error: string }> {
  try {
    const ctx = await requireCompanyContext();
    if (!can(ctx, "product-invoices:manage")) {
      throw new ForbiddenError();
    }

    const parsed = productInvoiceInutilizationSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? "Dados de inutilização inválidos.",
      };
    }

    const res = await inutilizeProductInvoiceRange({
      companyId: ctx.companyId,
      issuerId: parsed.data.issuerId,
      environment: parsed.data.environment,
      series: parsed.data.series,
      startNumber: parsed.data.startNumber,
      endNumber: parsed.data.endNumber,
      year: parsed.data.year,
      justification: parsed.data.justification,
      userId: ctx.userId,
    });

    revalidatePath("/product-invoices/number-gaps");
    revalidatePath("/product-invoices");

    return {
      ok: true,
      message: `Faixa ${parsed.data.startNumber}..${parsed.data.endNumber} inutilizada na SEFAZ! [${res.cStat}] ${res.xMotivo}${res.protocol ? ` · Protocolo ${res.protocol}` : ""}`,
    };
  } catch (err) {
    if (err instanceof ForbiddenError) {
      return { ok: false, error: "Sem permissão para inutilizar numeração." };
    }
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Erro ao inutilizar faixa na SEFAZ.",
    };
  }
}
