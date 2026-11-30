"use client";

import Link from "next/link";
import { CheckIcon, ClockIcon, ExternalLinkIcon, Loader2Icon, XIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type {
  BillingEmailProgressItem,
  BillingEmailProgressState,
} from "@/hooks/use-billing-batch-email";
import { formatCurrency } from "@/lib/format-currency";
import { cn } from "@/lib/utils";

type BillingEmailProgressDialogProps = {
  open: boolean;
  items: BillingEmailProgressItem[];
  running: boolean;
  onClose: () => void;
  onRetryFailed?: () => void;
};

function StateIcon({ state }: { state: BillingEmailProgressState }) {
  if (state === "processing") {
    return <Loader2Icon className="size-4 shrink-0 animate-spin text-primary" aria-hidden />;
  }
  if (state === "success") {
    return <CheckIcon className="size-4 shrink-0 text-success" aria-hidden />;
  }
  if (state === "error") {
    return <XIcon className="size-4 shrink-0 text-destructive" aria-hidden />;
  }
  return <ClockIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />;
}

export function BillingEmailProgressDialog({
  open,
  items,
  running,
  onClose,
  onRetryFailed,
}: BillingEmailProgressDialogProps) {
  const total = items.length;
  const success = items.filter((i) => i.state === "success").length;
  const failed = items.filter((i) => i.state === "error").length;
  const done = success + failed;
  const percent = total > 0 ? Math.round((done / total) * 100) : 0;

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!running && !nextOpen) {
          onClose();
        }
      }}
    >
      <DialogContent
        className="max-h-[90vh] max-w-lg gap-0 overflow-hidden p-0"
        showCloseButton={!running}
        onInteractOutside={(event) => {
          if (running) event.preventDefault();
        }}
        onEscapeKeyDown={(event) => {
          if (running) event.preventDefault();
        }}
      >
        <DialogHeader className="space-y-3 border-b px-6 py-4">
          <div className="space-y-1">
            <DialogTitle>
              {running
                ? "Enviando cobranças por e-mail (Zoho SMTP)..."
                : "Envio de cobranças concluído"}
            </DialogTitle>
            <DialogDescription>
              {running
                ? `Processando ${done} de ${total} título(s) item a item com anexos (Boleto, DANFSe e XML).`
                : `${success} enviado(s) com sucesso${failed > 0 ? ` · ${failed} com falha` : ""}.`}
            </DialogDescription>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
            <div
              className="h-full rounded-full bg-primary transition-all duration-300"
              style={{ width: `${percent}%` }}
            />
          </div>
        </DialogHeader>

        <ul className="max-h-80 space-y-2 overflow-y-auto px-6 py-4 text-sm">
          {items.map((item) => (
            <li
              key={item.id}
              className={cn(
                "rounded-md border px-3 py-2.5",
                item.state === "processing" && "border-primary/40 bg-primary/5",
                item.state === "success" && "border-success/30 bg-success-soft/50",
                item.state === "error" && "border-destructive/30 bg-destructive/5",
              )}
            >
              <div className="flex items-start gap-3">
                <StateIcon state={item.state} />
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <p className="font-medium">{item.label}</p>
                    {item.amount ? (
                      <p className="text-xs text-muted-foreground tabular-nums">
                        {formatCurrency(item.amount)}
                      </p>
                    ) : null}
                  </div>
                  <p
                    className={cn(
                      "text-xs",
                      item.state === "error"
                        ? "text-destructive"
                        : item.state === "success"
                          ? "text-success"
                          : "text-muted-foreground",
                    )}
                  >
                    {item.state === "pending"
                      ? "Na fila"
                      : item.state === "processing"
                        ? "Preparando anexos e enviando via Zoho SMTP…"
                        : item.message ??
                          (item.state === "success" ? "Enviado com sucesso" : "Falha no envio")}
                  </p>
                  {item.state === "success" ? (
                    <div className="flex gap-3 pt-0.5">
                      {item.publicUrl ? (
                        <a
                          href={item.publicUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                        >
                          2ª Via Online
                          <ExternalLinkIcon className="size-3" aria-hidden="true" />
                        </a>
                      ) : null}
                      <Link
                        href={`/accounts-receivable/${item.id}`}
                        className="text-xs text-muted-foreground hover:underline"
                      >
                        Abrir título
                      </Link>
                    </div>
                  ) : null}
                </div>
              </div>
            </li>
          ))}
        </ul>

        <DialogFooter className="flex-col gap-2 border-t px-6 py-4 sm:flex-col">
          {running ? (
            <p className="text-center text-xs text-muted-foreground">
              Não feche esta janela enquanto os e-mails estiverem sendo disparados.
            </p>
          ) : null}
          <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
            {!running && failed > 0 && onRetryFailed ? (
              <Button variant="outline" onClick={onRetryFailed} className="sm:mr-auto">
                Tentar novamente as falhas
              </Button>
            ) : null}
            <Button
              variant="outline"
              disabled={running}
              onClick={onClose}
              className="w-full sm:w-auto"
            >
              {running ? "Processando..." : "Fechar"}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
