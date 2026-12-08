"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import {
  CheckIcon,
  CopyIcon,
  DownloadIcon,
  LandmarkIcon,
  QrCodeIcon,
  RefreshCwIcon,
  Trash2Icon,
} from "lucide-react";

import { cancelInterBoletoAction, emitInterBoletoAction } from "@/actions/inter";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { formatCurrency } from "@/lib/format-currency";
import {
  computeReceivableNetBoletoAmount,
  formatLinhaDigitavel,
  isInterBankCode,
} from "@/lib/inter-helpers";
import type { BankAccountOption } from "@/server/dal/bank-accounts";

type AccountReceivableBoletoSectionProps = {
  accountReceivableId: string;
  status: "pending" | "partially_paid" | "paid" | "canceled";
  amount: string;
  unconditionalDiscount: string;
  withheldTotal: string | null;
  bankAccountId: string | null;
  boletoProvider: string | null;
  nossoNumero: string | null;
  boletoExternalId: string | null;
  linhaDigitavel: string | null;
  pixCopyPaste: string | null;
  boletoPdfKey: string | null;
  boletoGeneratedAt: Date | null;
  bankAccounts: BankAccountOption[];
};

export function AccountReceivableBoletoSection({
  accountReceivableId,
  status,
  amount,
  unconditionalDiscount,
  withheldTotal,
  bankAccountId,
  boletoProvider,
  nossoNumero,
  boletoExternalId,
  linhaDigitavel,
  pixCopyPaste,
  boletoPdfKey,
  boletoGeneratedAt,
  bankAccounts,
}: AccountReceivableBoletoSectionProps) {
  const router = useRouter();
  const interAccounts = bankAccounts.filter(
    (b) => isInterBankCode(b.bankCode) && b.hasInterCredentials,
  );
  const defaultInter =
    interAccounts.find((b) => b.id === bankAccountId) ??
    interAccounts.find((b) => b.isDefault) ??
    interAccounts[0] ??
    null;

  const [selectedBankId, setSelectedBankId] = useState(defaultInter?.id ?? "");
  const [feedback, setFeedback] = useState<{ kind: "success" | "error"; text: string } | null>(
    null,
  );
  const [copiedField, setCopiedField] = useState<"linha" | "pix" | null>(null);
  const [isPending, startTransition] = useTransition();

  const hasBoleto = Boolean(boletoExternalId || boletoGeneratedAt || nossoNumero);
  const canIssue = status === "pending" || status === "partially_paid";
  const netAmount = computeReceivableNetBoletoAmount({
    amount,
    unconditionalDiscount,
    withheldTotal,
  });
  const withheldNum = Number(withheldTotal ?? 0);
  const discountNum = Number(unconditionalDiscount ?? 0);

  const handleCopy = async (kind: "linha" | "pix", text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedField(kind);
      setTimeout(() => setCopiedField(null), 2000);
    } catch {
      setFeedback({ kind: "error", text: "Não foi possível copiar para a área de transferência." });
    }
  };

  const handleEmit = (regenerate = false) => {
    if (
      regenerate &&
      !window.confirm(
        "Cancelar a cobrança Inter atual e emitir um novo Boleto + Pix para este título?",
      )
    ) {
      return;
    }

    setFeedback(null);
    startTransition(async () => {
      const res = await emitInterBoletoAction({
        accountReceivableId,
        bankAccountId: selectedBankId || undefined,
        regenerate,
      });

      setFeedback({
        kind: res.success ? "success" : "error",
        text: res.message ?? (res.success ? "Boleto emitido." : "Falha na emissão."),
      });
      if (res.success) {
        router.refresh();
      }
    });
  };

  const handleCancelBoleto = () => {
    if (!window.confirm("Cancelar esta cobrança no Banco Inter?")) {
      return;
    }

    setFeedback(null);
    startTransition(async () => {
      const res = await cancelInterBoletoAction(accountReceivableId);
      setFeedback({
        kind: res.success ? "success" : "error",
        text: res.message ?? (res.success ? "Cobrança cancelada." : "Falha ao cancelar."),
      });
      if (res.success) {
        router.refresh();
      }
    });
  };

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2 text-base">
            <LandmarkIcon className="size-4 text-primary" />
            Boleto + Pix (Banco Inter v3)
          </CardTitle>
          <span className="text-xs text-muted-foreground">
            Valor líquido da cobrança:{" "}
            <strong className="text-foreground tabular-nums">
              {formatCurrency(netAmount)}
            </strong>
          </span>
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        {withheldNum > 0 || discountNum > 0 ? (
          <p className="rounded-md border border-primary/20 bg-primary/[0.04] px-3 py-2 text-xs text-muted-foreground">
            Valor ajustado automaticamente pelas regras fiscais do título: bruto{" "}
            <strong>{formatCurrency(amount)}</strong>
            {discountNum > 0 ? ` − desconto ${formatCurrency(discountNum)}` : ""}
            {withheldNum > 0 ? ` − retenções NFS-e ${formatCurrency(withheldNum)}` : ""} ={" "}
            <strong className="text-primary">{formatCurrency(netAmount)}</strong>.
          </p>
        ) : null}

        {feedback ? (
          <div
            className={`rounded-md border px-3 py-2 text-sm ${
              feedback.kind === "success"
                ? "border-success/30 bg-success-soft text-success"
                : "border-destructive/30 bg-destructive/10 text-destructive"
            }`}
          >
            {feedback.text}
          </div>
        ) : null}

        {hasBoleto ? (
          <div className="space-y-3">
            <div className="grid gap-3 rounded-lg border bg-muted/30 p-3 text-sm sm:grid-cols-3">
              <div>
                <p className="text-xs text-muted-foreground">Provedor</p>
                <p className="font-medium">
                  {boletoProvider === "inter" ? "Banco Inter (077)" : boletoProvider ?? "Boleto"}
                </p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Nosso Número</p>
                <p className="font-mono font-medium">{nossoNumero ?? "—"}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Gerado em</p>
                <p className="font-medium">
                  {boletoGeneratedAt
                    ? new Date(boletoGeneratedAt).toLocaleString("pt-BR")
                    : "—"}
                </p>
              </div>
            </div>

            {linhaDigitavel ? (
              <div className="space-y-1">
                <p className="text-xs font-medium text-muted-foreground">Linha digitável</p>
                <div className="flex items-center gap-2 rounded-md border bg-muted/20 px-3 py-2">
                  <code className="min-w-0 flex-1 break-all font-mono text-xs">
                    {formatLinhaDigitavel(linhaDigitavel)}
                  </code>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => void handleCopy("linha", linhaDigitavel)}
                  >
                    {copiedField === "linha" ? (
                      <CheckIcon className="mr-1 size-3.5 text-success" />
                    ) : (
                      <CopyIcon className="mr-1 size-3.5" />
                    )}
                    {copiedField === "linha" ? "Copiado" : "Copiar"}
                  </Button>
                </div>
              </div>
            ) : null}

            {pixCopyPaste ? (
              <div className="space-y-1">
                <p className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                  <QrCodeIcon className="size-3.5 text-primary" />
                  Pix Copia e Cola
                </p>
                <div className="flex items-center gap-2 rounded-md border bg-muted/20 px-3 py-2">
                  <code className="min-w-0 flex-1 truncate font-mono text-xs">
                    {pixCopyPaste}
                  </code>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => void handleCopy("pix", pixCopyPaste)}
                  >
                    {copiedField === "pix" ? (
                      <CheckIcon className="mr-1 size-3.5 text-success" />
                    ) : (
                      <CopyIcon className="mr-1 size-3.5" />
                    )}
                    {copiedField === "pix" ? "Copiado" : "Copiar Pix"}
                  </Button>
                </div>
              </div>
            ) : null}

            <div className="flex flex-wrap gap-2 pt-1">
              {boletoPdfKey ? (
                <Button asChild size="sm" variant="outline">
                  <a
                    href={`/api/accounts-receivable/${accountReceivableId}/boleto`}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <DownloadIcon className="mr-1.5 size-4" />
                    Baixar PDF do boleto
                  </a>
                </Button>
              ) : null}

              {canIssue ? (
                <>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={isPending}
                    onClick={() => handleEmit(true)}
                  >
                    <RefreshCwIcon className="mr-1.5 size-3.5" />
                    {isPending ? "Processando..." : "Regenerar boleto"}
                  </Button>

                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="text-destructive hover:text-destructive"
                    disabled={isPending}
                    onClick={handleCancelBoleto}
                  >
                    <Trash2Icon className="mr-1 size-3.5" />
                    Cancelar no Inter
                  </Button>
                </>
              ) : null}
            </div>
          </div>
        ) : canIssue ? (
          interAccounts.length === 0 ? (
            <div className="flex flex-col gap-2 rounded-md border border-dashed p-4 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
              <p>
                Nenhuma conta do Banco Inter (077) com credenciais mTLS está configurada ainda.
              </p>
              <Button asChild size="sm" variant="outline" className="shrink-0">
                <Link href="/banking">Configurar Banco Inter</Link>
              </Button>
            </div>
          ) : (
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
              <div className="flex-1 space-y-1.5">
                <Label htmlFor="inter-boleto-account">Conta Banco Inter (077)</Label>
                <Select value={selectedBankId} onValueChange={setSelectedBankId}>
                  <SelectTrigger id="inter-boleto-account" className="w-full">
                    <SelectValue placeholder="Selecione a conta Inter" />
                  </SelectTrigger>
                  <SelectContent>
                    {interAccounts.map((bank) => (
                      <SelectItem key={bank.id} value={bank.id}>
                        {bank.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <Button
                type="button"
                disabled={isPending || !selectedBankId}
                onClick={() => handleEmit(false)}
              >
                <LandmarkIcon className="mr-1.5 size-4" />
                {isPending ? "Emitindo no Inter..." : "Emitir Boleto + Pix Inter"}
              </Button>
            </div>
          )
        ) : (
          <p className="text-sm text-muted-foreground">
            Nenhum boleto Inter foi emitido para este título.
          </p>
        )}
      </CardContent>
    </Card>
  );
}
