"use server";

import { revalidatePath } from "next/cache";

import { calculateContractReadjustment, compareCalendarDatesUtc } from "@/lib/billing";
import { formatDate, toDateInputValue } from "@/lib/format-currency";
import {
  contractReadjustmentSchema,
  deleteContractReadjustmentSchema,
  type ContractReadjustmentFormState,
} from "@/schemas/contract-readjustments";
import { requireCompanyContext } from "@/server/dal/context";
import {
  createContractReadjustment,
  deleteContractReadjustment,
  getLatestContractReadjustment,
  listContractReadjustments,
} from "@/server/dal/contract-readjustments";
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
  const [contract, latestReadjustment] = await Promise.all([
    getContractById(parsed.data.contractId),
    getLatestContractReadjustment(parsed.data.contractId),
  ]);

  if (!contract) {
    return {
      errors: { form: ["Contrato não encontrado"] },
    };
  }

  if (compareCalendarDatesUtc(parsed.data.effectiveDate, contract.startDate) < 0) {
    return {
      errors: {
        effectiveDate: [
          `A data de vigência não pode ser anterior ao início do contrato (${formatDate(contract.startDate)})`,
        ],
      },
    };
  }

  if (
    latestReadjustment &&
    compareCalendarDatesUtc(parsed.data.effectiveDate, latestReadjustment.effectiveDate) < 0
  ) {
    return {
      errors: {
        effectiveDate: [
          `A data de vigência deve ser igual ou posterior ao último reajuste (${formatDate(latestReadjustment.effectiveDate)}). Para corrigir uma data anterior, desfaça o último reajuste no histórico.`,
        ],
      },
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

  const newAmountFormatted = calc.newAmount.toFixed(2);

  const readjustment = await db.transaction(async (tx) => {
    const record = await createContractReadjustment(
      {
        contractId: contract.id,
        previousAmount: calc.previousAmount.toFixed(2),
        newAmount: newAmountFormatted,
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
        amount: newAmountFormatted,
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
  revalidatePath("/dashboard");

  return {
    success: true,
    readjustmentId: readjustment.id,
    newAmount: newAmountFormatted,
    effectiveDate: toDateInputValue(parsed.data.effectiveDate),
  };
}

export async function deleteContractReadjustmentAction(
  input: unknown,
): Promise<ContractReadjustmentFormState> {
  const parsed = deleteContractReadjustmentSchema.safeParse(input);

  if (!parsed.success) {
    return {
      errors: parsed.error.flatten().fieldErrors,
    };
  }

  const contract = await getContractById(parsed.data.contractId);

  if (!contract) {
    return {
      errors: { form: ["Contrato não encontrado"] },
    };
  }

  const outcome = await db.transaction(
    async (
      tx,
    ): Promise<
      | { ok: false; error: string }
      | { ok: true; restoredAmount: string; restoredLastReadjustedAt: Date | null }
    > => {
      const readjustments = await listContractReadjustments(contract.id, tx);
      const latest = readjustments[0];

      if (!latest || latest.id !== parsed.data.readjustmentId) {
        return {
          ok: false,
          error:
            "Apenas o reajuste mais recente pode ser desfeito para manter a integridade do histórico",
        };
      }

      const deleted = await deleteContractReadjustment(latest.id, contract.id, tx);
      if (!deleted) {
        return { ok: false, error: "Reajuste não encontrado" };
      }

      const previous = readjustments[1] ?? null;
      const restoredAmount = previous ? previous.newAmount : contract.originalAmount;
      const restoredLastReadjustedAt = previous ? previous.effectiveDate : null;

      await updateContractAmountAfterReadjustment(
        contract.id,
        {
          amount: restoredAmount,
          lastReadjustedAt: restoredLastReadjustedAt,
        },
        tx,
      );

      return {
        ok: true,
        restoredAmount,
        restoredLastReadjustedAt,
      };
    },
  );

  if (!outcome.ok) {
    return {
      errors: { form: [outcome.error] },
    };
  }

  revalidatePath("/contracts");
  revalidatePath(`/contracts/${contract.id}`);
  revalidatePath("/billing");
  revalidatePath(`/clients/${contract.clientId}`);
  revalidatePath("/dashboard");

  return {
    success: true,
    newAmount: outcome.restoredAmount,
    effectiveDate: outcome.restoredLastReadjustedAt
      ? toDateInputValue(outcome.restoredLastReadjustedAt)
      : "",
  };
}
