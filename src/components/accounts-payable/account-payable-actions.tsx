"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { CheckCircle2 } from "lucide-react";

import {
  archiveAccountPayableAction,
  cancelAccountPayableAction,
  settleAccountPayableAction,
} from "@/actions/accounts-payable";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { computeSettlementOutcome } from "@/lib/billing";
import { formatCurrency, toDateInputValue } from "@/lib/format-currency";
import type { AccountPayableFormState } from "@/schemas/accounts-payable";
import { PAYMENT_METHOD_OPTIONS } from "@/schemas/accounts-receivable";
import type { BankAccountOption } from "@/server/dal/bank-accounts";

type AccountPayableActionsProps = {
  accountPayableId: string;
  status: "pending" | "partially_paid" | "paid" | "canceled";
  amount: string;
  paidAmount?: string | null;
  interestAmount?: string;
  fineAmount?: string;
  discountAmount?: string;
  defaultBankAccountId?: string | null;
  defaultPaymentMethod?: string | null;
  bankAccounts?: BankAccountOption[];
};

export function AccountPayableActions({
  accountPayableId,
  status,
  amount,
  paidAmount,
  interestAmount = "0",
  fineAmount = "0",
  discountAmount = "0",
  defaultBankAccountId,
  defaultPaymentMethod,
  bankAccounts = [],
}: AccountPayableActionsProps) {
  const router = useRouter();
  const nominalNum = Number(amount);
  const prevPaidNum = Number(paidAmount ?? 0);
  const prevInterestNum = Number(interestAmount ?? 0);
  const prevFineNum = Number(fineAmount ?? 0);
  const prevDiscountNum = Number(discountAmount ?? 0);

  const initialBaseline = computeSettlementOutcome({
    nominalAmount: nominalNum,
    previouslyPaid: prevPaidNum,
    previousInterest: prevInterestNum,
    previousFine: prevFineNum,
    previousDiscount: prevDiscountNum,
  });

  const [state, setState] = useState<AccountPayableFormState>({});
  const [showPayForm, setShowPayForm] = useState(false);
  const [paymentDate, setPaymentDate] = useState(() => toDateInputValue(new Date()));
  const [paymentMethod, setPaymentMethod] = useState<string>(defaultPaymentMethod || "pix");
  const [bankAccountId, setBankAccountId] = useState<string>(defaultBankAccountId || "");
  const [paidNowInput, setPaidNowInput] = useState<string>(
    initialBaseline.remainingNominalBefore.toFixed(2),
  );
  const [interestInput, setInterestInput] = useState<string>("0");
  const [fineInput, setFineInput] = useState<string>("0");
  const [discountInput, setDiscountInput] = useState<string>("0");
  const [notes, setNotes] = useState("");
  const [isPayPending, startPayTransition] = useTransition();
  const [isCancelPending, startCancelTransition] = useTransition();
  const [isArchivePending, startArchiveTransition] = useTransition();

  if (status === "paid") {
    return null;
  }

  const paidNowNum = Number(paidNowInput.replace(",", "."));
  const interestNowNum = Math.max(0, Number(interestInput.replace(",", ".")) || 0);
  const fineNowNum = Math.max(0, Number(fineInput.replace(",", ".")) || 0);
  const discountNowNum = Math.max(0, Number(discountInput.replace(",", ".")) || 0);

  const previewOutcome = computeSettlementOutcome({
    nominalAmount: nominalNum,
    previouslyPaid: prevPaidNum,
    previousInterest: prevInterestNum,
    previousFine: prevFineNum,
    previousDiscount: prevDiscountNum,
    paidNow: Number.isFinite(paidNowNum) && paidNowInput.trim() !== "" ? paidNowNum : null,
    interestAmount: interestNowNum,
    fineAmount: fineNowNum,
    discountAmount: discountNowNum,
  });

  const handlePay = () => {
    startPayTransition(async () => {
      const result = await settleAccountPayableAction(accountPayableId, {
        paymentDate,
        paymentMethod,
        bankAccountId,
        paidAmount: paidNowInput.trim() === "" ? undefined : paidNowInput,
        interestAmount: interestInput || "0",
        fineAmount: fineInput || "0",
        discountAmount: discountInput || "0",
        notes,
      });

      if (!result.success) {
        setState(result);
        return;
      }

      setShowPayForm(false);
      router.refresh();
    });
  };

  const handleCancel = () => {
    if (!window.confirm("Cancelar esta conta a pagar?")) {
      return;
    }

    startCancelTransition(async () => {
      const result = await cancelAccountPayableAction(accountPayableId);
      if (!result.success) {
        setState(result);
        return;
      }
      router.refresh();
    });
  };

  const handleArchive = () => {
    if (!window.confirm("Arquivar permanentemente esta conta a pagar e seu anexo?")) {
      return;
    }

    startArchiveTransition(async () => {
      const result = await archiveAccountPayableAction(accountPayableId);
      if (result && !result.success) {
        setState(result);
      }
    });
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <CheckCircle2 className="size-4 text-primary" />
          Pagamento e ações
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {status !== "canceled" ? (
          <div className="grid gap-3 rounded-lg border bg-muted/30 p-3 text-sm sm:grid-cols-3">
            <div>
              <p className="text-xs text-muted-foreground">Valor nominal</p>
              <p className="font-semibold tabular-nums">{formatCurrency(nominalNum)}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Já pago</p>
              <p className="font-semibold text-success tabular-nums">
                {formatCurrency(prevPaidNum)}
              </p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Saldo em aberto</p>
              <p className="font-semibold text-primary tabular-nums">
                {formatCurrency(initialBaseline.remainingNominalBefore)}
              </p>
            </div>
          </div>
        ) : null}

        {state.errors?.form ? (
          <p className="text-sm text-destructive">{state.errors.form.join(", ")}</p>
        ) : null}

        {status === "canceled" ? (
          <div className="flex flex-wrap gap-2">
            <Button
              variant="destructive"
              onClick={handleArchive}
              disabled={isArchivePending}
            >
              {isArchivePending ? "Arquivando..." : "Arquivar conta"}
            </Button>
          </div>
        ) : !showPayForm ? (
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => setShowPayForm(true)}>
              {status === "partially_paid" ? "Registrar novo pagamento" : "Registrar pagamento"}
            </Button>
            {status === "pending" ? (
              <>
                <Button
                  variant="outline"
                  onClick={handleCancel}
                  disabled={isCancelPending || isArchivePending}
                >
                  {isCancelPending ? "Cancelando..." : "Cancelar conta"}
                </Button>
                <Button
                  variant="destructive"
                  onClick={handleArchive}
                  disabled={isCancelPending || isArchivePending}
                >
                  {isArchivePending ? "Arquivando..." : "Arquivar"}
                </Button>
              </>
            ) : null}
          </div>
        ) : (
          <div className="space-y-4">
            <div className="grid gap-4 md:grid-cols-3">
              <div className="space-y-2">
                <Label htmlFor="ap-paymentDate">Data do pagamento</Label>
                <Input
                  id="ap-paymentDate"
                  type="date"
                  value={paymentDate}
                  onChange={(e) => setPaymentDate(e.target.value)}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="ap-paymentMethod">Forma de pagamento</Label>
                <Select value={paymentMethod} onValueChange={setPaymentMethod}>
                  <SelectTrigger id="ap-paymentMethod" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {PAYMENT_METHOD_OPTIONS.map((option) => (
                      <SelectItem key={option.value} value={option.value}>
                        {option.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label htmlFor="ap-settleBank">Conta bancária de saída</Label>
                <Select
                  value={bankAccountId || "__none__"}
                  onValueChange={(value) =>
                    setBankAccountId(value === "__none__" ? "" : value)
                  }
                >
                  <SelectTrigger id="ap-settleBank" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none__">Manter atual / nenhuma</SelectItem>
                    {bankAccounts.map((bank) => (
                      <SelectItem key={bank.id} value={bank.id}>
                        {bank.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="space-y-2">
                <Label htmlFor="ap-paidNow">Valor pago agora (R$)</Label>
                <Input
                  id="ap-paidNow"
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={paidNowInput}
                  onChange={(e) => setPaidNowInput(e.target.value)}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="ap-interest">Juros (R$)</Label>
                <Input
                  id="ap-interest"
                  type="number"
                  min="0"
                  step="0.01"
                  value={interestInput}
                  onChange={(e) => setInterestInput(e.target.value)}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="ap-fine">Multa (R$)</Label>
                <Input
                  id="ap-fine"
                  type="number"
                  min="0"
                  step="0.01"
                  value={fineInput}
                  onChange={(e) => setFineInput(e.target.value)}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="ap-discount">Desconto obtido (R$)</Label>
                <Input
                  id="ap-discount"
                  type="number"
                  min="0"
                  step="0.01"
                  value={discountInput}
                  onChange={(e) => setDiscountInput(e.target.value)}
                />
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="ap-payNotes">Observações</Label>
              <Input
                id="ap-payNotes"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Ex.: Pago via Inter — comprovante anexado acima"
              />
            </div>

            <div
              className={`rounded-md border px-3 py-2 text-sm ${
                previewOutcome.nextStatus === "paid"
                  ? "border-success/30 bg-success-soft text-success"
                  : "border-warning/30 bg-warning-soft text-warning"
              }`}
            >
              {previewOutcome.nextStatus === "paid"
                ? `Quitação total — conta será marcada como Paga (total pago: ${formatCurrency(previewOutcome.nextPaidAmount)}).`
                : `Baixa parcial — restará ${formatCurrency(previewOutcome.remainingNominalAfter)} em aberto.`}
            </div>

            <div className="flex gap-2">
              <Button onClick={handlePay} disabled={isPayPending}>
                {isPayPending
                  ? "Registrando..."
                  : previewOutcome.nextStatus === "paid"
                    ? "Confirmar pagamento"
                    : "Confirmar baixa parcial"}
              </Button>
              <Button variant="outline" onClick={() => setShowPayForm(false)}>
                Voltar
              </Button>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
