"use client";

import { useRouter } from "next/navigation";
import { useCallback, useState, useTransition, type Dispatch, type SetStateAction } from "react";

import { emitInterBoletoAction } from "@/actions/inter";

export type InterBoletoProgressState = "pending" | "processing" | "success" | "error";

export type InterBoletoTarget = {
  id: string;
  label: string;
  amount?: string;
};

export type InterBoletoProgressItem = InterBoletoTarget & {
  state: InterBoletoProgressState;
  message?: string;
  nossoNumero?: string;
};

async function runInterEmissionForIds(
  ids: string[],
  bankAccountId: string | undefined,
  setItems: Dispatch<SetStateAction<InterBoletoProgressItem[]>>,
) {
  for (const id of ids) {
    setItems((current) =>
      current.map((item) => (item.id === id ? { ...item, state: "processing" } : item)),
    );

    const res = await emitInterBoletoAction({
      accountReceivableId: id,
      bankAccountId,
    });

    setItems((current) =>
      current.map((item) =>
        item.id === id
          ? {
              ...item,
              state: res.success ? "success" : "error",
              message: res.message,
              nossoNumero: res.data?.nossoNumero,
            }
          : item,
      ),
    );
  }
}

export function useInterBatchBoleto() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<InterBoletoProgressItem[]>([]);
  const [lastBankAccountId, setLastBankAccountId] = useState<string | undefined>(undefined);
  const [isPending, startTransition] = useTransition();

  const startEmission = useCallback(
    (targets: InterBoletoTarget[], bankAccountId?: string) => {
      if (targets.length === 0) return;

      setOpen(true);
      setLastBankAccountId(bankAccountId);
      setItems(targets.map((target) => ({ ...target, state: "pending" })));

      startTransition(async () => {
        await runInterEmissionForIds(
          targets.map((t) => t.id),
          bankAccountId,
          setItems,
        );
        router.refresh();
      });
    },
    [router],
  );

  const retryFailed = useCallback(() => {
    const failedIds = items.filter((item) => item.state === "error").map((item) => item.id);
    if (failedIds.length === 0) return;

    setItems((current) =>
      current.map((item) =>
        failedIds.includes(item.id)
          ? { ...item, state: "pending", message: undefined, nossoNumero: undefined }
          : item,
      ),
    );

    startTransition(async () => {
      await runInterEmissionForIds(failedIds, lastBankAccountId, setItems);
      router.refresh();
    });
  }, [items, lastBankAccountId, router]);

  const close = useCallback(() => {
    setOpen(false);
  }, []);

  return {
    open,
    items,
    running: isPending,
    startEmission,
    retryFailed,
    close,
  };
}
