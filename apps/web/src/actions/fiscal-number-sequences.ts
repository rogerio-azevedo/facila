"use server";

import { revalidatePath } from "next/cache";

import { fiscalSequenceSetSchema } from "@/schemas/fiscal-number-sequences";
import { ForbiddenError, requireCompanyContext } from "@/server/dal/context";
import { setNextFiscalNumberInternal } from "@/server/dal/fiscal-number-sequences";
import { getIssuerById } from "@/server/dal/issuers";
import { can } from "@/server/policies";

export async function updateFiscalNumberSequenceAction(
  input: unknown,
): Promise<{ ok: true; message: string } | { ok: false; error: string }> {
  try {
    const ctx = await requireCompanyContext();
    if (!can(ctx, "issuers:manage")) {
      throw new ForbiddenError();
    }

    const parsed = fiscalSequenceSetSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? "Sequência fiscal inválida.",
      };
    }

    const issuer = await getIssuerById(parsed.data.issuerId);
    if (!issuer) {
      return { ok: false, error: "Emissor não encontrado." };
    }

    await setNextFiscalNumberInternal({
      companyId: ctx.companyId,
      issuerId: parsed.data.issuerId,
      environment: parsed.data.environment,
      model: parsed.data.model,
      series: parsed.data.series,
      nextNumber: parsed.data.nextNumber,
    });

    revalidatePath(`/issuers/${issuer.id}`);
    revalidatePath("/product-invoices");
    return {
      ok: true,
      message: `Próximo número NF-e Série ${parsed.data.series} (${parsed.data.environment}) ajustado para ${parsed.data.nextNumber}.`,
    };
  } catch (err) {
    if (err instanceof ForbiddenError) {
      return { ok: false, error: "Sem permissão para alterar numeração fiscal." };
    }
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Erro ao atualizar numeração fiscal.",
    };
  }
}
