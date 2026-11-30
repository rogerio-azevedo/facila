"use server";

import { revalidatePath } from "next/cache";

import { calculateContractReadjustment } from "@/lib/billing";
import {
  contractReadjustmentSchema,
  type ContractReadjustmentFormState,
} from "@/schemas/contract-readjustments";
import { requireCompanyContext } from "@/server/dal/context";
import { createContractReadjustment } from "@/server/dal/contract-readjustments";
import {
  getContractById,
  updateContractAmountAfterReadjustment,
} from "@/server/dal/contracts";
import { db } from "@/server/db";

export async function applyContractReadjustmentAction(
  input: unknown,
): Promise<ContractReadjustmentFormState> {
  const parsed = contractReadjustmentSchema.safeParse(input);

  if (!parsed.success) {
    return {
      errors: parsed.error.flatten().fieldErrors,
    };
  }

  const ctx = await requireCompanyContext();
  const contract = await getContractById(parsed.data.contractId);

  if (!contract) {
    return {
      errors: { form: ["Contrato não encontrado"] },
    };
  }

  let calc: ReturnType<typeof calculateContractReadjustment>;
  try {
    calc = calculateContractReadjustment({
      previousAmount: Number(contract.amount),
      percentApplied: parsed.data.mode === "percent" ? parsed.data.percentApplied : undefined,
      newAmount: parsed.data.mode === "amount" ? parsed.data.newAmount : undefined,
    });
  } catch {
    return {
      errors: { form: ["Não foi possível calcular o reajuste com os valores informados"] },
    };
  }

  const readjustment = await db.transaction(async (tx) => {
    const record = await createContractReadjustment(
      {
        contractId: contract.id,
        previousAmount: calc.previousAmount.toFixed(2),
        newAmount: calc.newAmount.toFixed(2),
        percentApplied: calc.percentApplied.toFixed(4),
        indexUsed: parsed.data.indexUsed,
        effectiveDate: parsed.data.effectiveDate,
        notes: parsed.data.notes ?? null,
        appliedByUserId: ctx.userId,
      },
      tx,
    );

    await updateContractAmountAfterReadjustment(
      contract.id,
      {
        amount: calc.newAmount.toFixed(2),
        lastReadjustedAt: parsed.data.effectiveDate,
      },
      tx,
    );

    return record;
  });

  revalidatePath("/contracts");
  revalidatePath(`/contracts/${contract.id}`);
  revalidatePath("/billing");
  revalidatePath(`/clients/${contract.clientId}`);

  return {
    success: true,
    readjustmentId: readjustment.id,
  };
}
