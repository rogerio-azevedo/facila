"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { CheckCircle2 } from "lucide-react";

import {
  cancelAccountReceivableAction,
  settleAccountReceivableAction,
} from "@/actions/accounts-receivable";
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
import {
  PAYMENT_METHOD_OPTIONS,
  type AccountReceivableFormState,
} from "@/schemas/accounts-receivable";
import type { BankAccountOption } from "@/server/dal/bank-accounts";

type AccountReceivableActionsProps = {
  accountReceivableId: string;
  status: "pending" | "partially_paid" | "paid" | "canceled";
  amount: string;
  paidAmount?: string | null;
  interestAmount?: string;
  fineAmount?: string;
  discountAmount?: string;
  withheldTotal?: string | null;
  unconditionalDiscount?: string;
  defaultBankAccountId?: string | null;
  defaultPaymentMethod?: string | null;
  bankAccounts?: BankAccountOption[];
};

export function AccountReceivableActions({
  accountReceivableId,
  status,
  amount,
  paidAmount,
  interestAmount = "0",
  fineAmount = "0",
  discountAmount = "0",
  withheldTotal,
  unconditionalDiscount = "0",
  defaultBankAccountId,
  defaultPaymentMethod,
  bankAccounts = [],
}: AccountReceivableActionsProps) {
  const router = useRouter();
  const nominalNum = Number(amount);
  const prevPaidNum = Number(paidAmount ?? 0);
  const prevInterestNum = Number(interestAmount ?? 0);
  const prevFineNum = Number(fineAmount ?? 0);
  const prevDiscountNum = Number(discountAmount ?? 0);
  const withheldNum = Number(withheldTotal ?? 0);
  const uncondDiscountNum = Number(unconditionalDiscount ?? 0);

  const initialBaseline = computeSettlementOutcome({
    nominalAmount: nominalNum,
    previouslyPaid: prevPaidNum,
    previousInterest: prevInterestNum,
    previousFine: prevFineNum,
    previousDiscount: prevDiscountNum,
  });

  const [state, setState] = useState<AccountReceivableFormState>({});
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

  if (status !== "pending" && status !== "partially_paid") {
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

  const estimatedNetAfterWithholdings = Math.max(
    0,
    nominalNum - uncondDiscountNum - withheldNum,
  );

  const handlePay = () => {
    startPayTransition(async () => {
      const result = await settleAccountReceivableAction(accountReceivableId, {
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
    if (!window.confirm("Cancelar este título?")) {
      return;
    }

    startCancelTransition(async () => {
      const result = await cancelAccountReceivableAction(accountReceivableId);

      if (!result.success) {
        setState(result);
        return;
      }

      router.refresh();
    });
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <CheckCircle2 className="size-4 text-primary" />
          Baixa e liquidação
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-3 rounded-lg border bg-muted/30 p-3 text-sm sm:grid-cols-3">
          <div>
            <p className="text-xs text-muted-foreground">Valor nominal</p>
            <p className="font-semibold tabular-nums">{formatCurrency(nominalNum)}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Já recebido</p>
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

        {withheldNum > 0 ? (
          <p className="text-xs text-muted-foreground">
            Este título possui {formatCurrency(withheldNum)} em retenções fiscais na NFS-e (valor
            líquido estimado: <strong>{formatCurrency(estimatedNetAfterWithholdings)}</strong>).
          </p>
        ) : null}

        {state.errors?.form ? (
          <p className="text-sm text-destructive">{state.errors.form.join(", ")}</p>
        ) : null}

        {!showPayForm ? (
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => setShowPayForm(true)}>
              {status === "partially_paid" ? "Registrar novo pagamento" : "Baixar título"}
            </Button>
            {status === "pending" ? (
              <Button
                variant="destructive"
                onClick={handleCancel}
                disabled={isCancelPending}
              >
                {isCancelPending ? "Cancelando..." : "Cancelar título"}
              </Button>
            ) : null}
          </div>
        ) : (
          <div className="space-y-4">
            <div className="grid gap-4 md:grid-cols-3">
              <div className="space-y-2">
                <Label htmlFor="paymentDate">Data do pagamento</Label>
                <Input
                  id="paymentDate"
                  type="date"
                  value={paymentDate}
                  onChange={(event) => setPaymentDate(event.target.value)}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="paymentMethod">Forma de pagamento</Label>
                <Select value={paymentMethod} onValueChange={setPaymentMethod}>
                  <SelectTrigger id="paymentMethod" className="w-full">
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
                <Label htmlFor="settleBankAccountId">Conta bancária</Label>
                <Select
                  value={bankAccountId || "__none__"}
                  onValueChange={(value) =>
                    setBankAccountId(value === "__none__" ? "" : value)
                  }
                >
                  <SelectTrigger id="settleBankAccountId" className="w-full">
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
                <Label htmlFor="paidNow">Valor recebido agora (R$)</Label>
                <Input
                  id="paidNow"
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={paidNowInput}
                  onChange={(event) => setPaidNowInput(event.target.value)}
                />
                {state.errors?.paidAmount ? (
                  <p className="text-xs text-destructive">{state.errors.paidAmount[0]}</p>
                ) : null}
              </div>

              <div className="space-y-2">
                <Label htmlFor="interestAmount">Juros (R$)</Label>
                <Input
                  id="interestAmount"
                  type="number"
                  min="0"
                  step="0.01"
                  value={interestInput}
                  onChange={(event) => setInterestInput(event.target.value)}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="fineAmount">Multa (R$)</Label>
                <Input
                  id="fineAmount"
                  type="number"
                  min="0"
                  step="0.01"
                  value={fineInput}
                  onChange={(event) => setFineInput(event.target.value)}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="discountAmount">Desconto financeiro (R$)</Label>
                <Input
                  id="discountAmount"
                  type="number"
                  min="0"
                  step="0.01"
                  value={discountInput}
                  onChange={(event) => setDiscountInput(event.target.value)}
                />
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="payNotes">Observações</Label>
              <Input
                id="payNotes"
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
                placeholder="Ex.: Recebido via PIX chave CNPJ"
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
                ? `Quitação total — título será marcado como Pago (acumulado recebido: ${formatCurrency(previewOutcome.nextPaidAmount)}).`
                : `Baixa parcial — título ficará como Parcialmente pago com saldo restante de ${formatCurrency(previewOutcome.remainingNominalAfter)}.`}
            </div>

            <div className="flex gap-2">
              <Button onClick={handlePay} disabled={isPayPending}>
                {isPayPending
                  ? "Registrando..."
                  : previewOutcome.nextStatus === "paid"
                    ? "Confirmar quitação"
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
