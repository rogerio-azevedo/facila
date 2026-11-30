"use client";

import { useRouter } from "next/navigation";
import { useCallback, useState, useTransition, type Dispatch, type SetStateAction } from "react";

import { sendBillingEmailAction } from "@/actions/billing-communications";
import type { BillingCommunicationKind } from "@/schemas/billing-communications";

export type BillingEmailProgressState = "pending" | "processing" | "success" | "error";

export type BillingEmailTarget = {
  id: string;
  label: string;
  amount?: string;
};

export type BillingEmailProgressItem = BillingEmailTarget & {
  state: BillingEmailProgressState;
  message?: string;
  publicUrl?: string;
};

async function runEmailDispatchForIds(
  ids: string[],
  kind: BillingCommunicationKind,
  setItems: Dispatch<SetStateAction<BillingEmailProgressItem[]>>,
) {
  for (const id of ids) {
    setItems((current) =>
      current.map((item) => (item.id === id ? { ...item, state: "processing" } : item)),
    );

    const res = await sendBillingEmailAction({
      accountReceivableId: id,
      kind,
    });

    setItems((current) =>
      current.map((item) =>
        item.id === id
          ? {
              ...item,
              state: res.success ? "success" : "error",
              message: res.message,
              publicUrl: res.publicUrl,
            }
          : item,
      ),
    );
  }
}

export function useBillingBatchEmail() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<BillingEmailProgressItem[]>([]);
  const [lastKind, setLastKind] = useState<BillingCommunicationKind>("invoice_package");
  const [isPending, startTransition] = useTransition();

  const startDispatch = useCallback(
    (targets: BillingEmailTarget[], kind: BillingCommunicationKind = "invoice_package") => {
      if (targets.length === 0) return;

      setOpen(true);
      setLastKind(kind);
      setItems(targets.map((target) => ({ ...target, state: "pending" })));

      startTransition(async () => {
        await runEmailDispatchForIds(
          targets.map((t) => t.id),
          kind,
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
          ? { ...item, state: "pending", message: undefined }
          : item,
      ),
    );

    startTransition(async () => {
      await runEmailDispatchForIds(failedIds, lastKind, setItems);
      router.refresh();
    });
  }, [items, lastKind, router]);

  const close = useCallback(() => {
    setOpen(false);
  }, []);

  return {
    open,
    items,
    running: isPending,
    startDispatch,
    retryFailed,
    close,
  };
}
