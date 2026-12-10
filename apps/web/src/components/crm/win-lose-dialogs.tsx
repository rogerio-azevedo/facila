"use client";

import { useState, useTransition } from "react";
import { CheckCircle2Icon, Loader2Icon, SearchIcon, XCircleIcon } from "lucide-react";

import { lookupCnpjAction } from "@/actions/cnpj";
import { loseOpportunityAction, winOpportunityAction } from "@/actions/crm-opportunities";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { CRM_SALE_TYPE_LABELS } from "@/lib/crm-helpers";

type WinOpportunityDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  opportunity: {
    id: string;
    title: string;
    version: number;
    saleType: "product" | "one_time_service" | "recurring_service" | "mixed";
  };
  account: {
    name: string;
    tradeName: string | null;
    normalizedDocument: string | null;
    clientId: string | null;
    email: string | null;
    phone: string | null;
  };
  onSuccess?: () => void;
};

export function WinOpportunityDialog({
  open,
  onOpenChange,
  opportunity,
  account,
  onSuccess,
}: WinOpportunityDialogProps) {
  const [isPending, startTransition] = useTransition();
  const [cnpjLoading, setCnpjLoading] = useState(false);
  const [saleType, setSaleType] = useState(opportunity.saleType);
  const [document, setDocument] = useState(account.normalizedDocument ?? "");
  const [legalName, setLegalName] = useState(account.name);
  const [tradeName, setTradeName] = useState(account.tradeName ?? "");
  const [email, setEmail] = useState(account.email ?? "");
  const [phone, setPhone] = useState(account.phone ?? "");
  const [error, setError] = useState<string | null>(null);
  const [idempotencyKey] = useState(
    () => `win-${opportunity.id}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
  );

  async function handleLookupCnpj() {
    const digits = document.replace(/\D/g, "");
    if (digits.length !== 14) {
      setError("Informe um CNPJ com 14 dígitos para consultar.");
      return;
    }
    setError(null);
    setCnpjLoading(true);
    try {
      const res = await lookupCnpjAction(digits);
      if (!res.success) {
        setError(res.message);
        return;
      }
      setLegalName(res.data.legalName);
      if (res.data.tradeName) setTradeName(res.data.tradeName);
      if (res.data.email && !email) setEmail(res.data.email);
      if (res.data.phone && !phone) setPhone(res.data.phone);
    } finally {
      setCnpjLoading(false);
    }
  }

  function handleConfirm(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      const res = await winOpportunityAction({
        opportunityId: opportunity.id,
        version: opportunity.version,
        idempotencyKey,
        saleType,
        document: document.trim() || null,
        legalName: legalName.trim() || null,
        tradeName: tradeName.trim() || null,
        email: email.trim() || null,
        phone: phone.trim() || null,
      });

      if (!res.success) {
        setError(res.error);
        return;
      }

      onOpenChange(false);
      onSuccess?.();
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-success">
            <CheckCircle2Icon className="size-5" aria-hidden="true" />
            Confirmar Venda Ganha
          </DialogTitle>
          <DialogDescription>
            {opportunity.title} · {account.tradeName || account.name}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleConfirm} className="space-y-4">
          <div className="rounded-lg border border-primary/20 bg-accent/40 p-3 text-xs text-foreground">
            <strong>Segurança ERP:</strong> Marcar como ganha cria ou vincula o cliente (com
            faturamento em lote desabilitado), mas <strong>não</strong> emite NF-e/NFS-e, não baixa
            estoque e não gera cobrança automaticamente.
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="winSaleType">Tipo de venda</Label>
            <Select
              value={saleType}
              onValueChange={(v) =>
                setSaleType(v as "product" | "one_time_service" | "recurring_service" | "mixed")
              }
            >
              <SelectTrigger id="winSaleType">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Object.entries(CRM_SALE_TYPE_LABELS).map(([val, label]) => (
                  <SelectItem key={val} value={val}>
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {account.clientId ? (
            <div className="rounded-lg border border-success/30 bg-success-soft/50 p-3 text-xs text-success">
              Esta ficha já está vinculada a um cliente ativo no ERP. Os dados fiscais existentes
              serão preservados integralmente.
            </div>
          ) : (
            <div className="space-y-3 rounded-lg border bg-muted/20 p-3">
              <p className="text-xs font-medium text-foreground">
                Vínculo com o ERP (opcional agora — se ficar em branco, salva como{" "}
                <em>Ganho · Cadastro pendente</em>)
              </p>

              <div className="space-y-1.5">
                <Label htmlFor="winDoc" className="text-xs">
                  CPF ou CNPJ
                </Label>
                <div className="flex gap-2">
                  <Input
                    id="winDoc"
                    placeholder="CPF (11 dígitos) ou CNPJ (14 dígitos)"
                    value={document}
                    onChange={(e) => setDocument(e.target.value)}
                    className="bg-card"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handleLookupCnpj}
                    disabled={cnpjLoading}
                  >
                    {cnpjLoading ? (
                      <Loader2Icon className="size-4 animate-spin" />
                    ) : (
                      <SearchIcon className="size-4" />
                    )}
                  </Button>
                </div>
              </div>

              <div className="grid gap-2.5 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label htmlFor="winLegalName" className="text-xs">
                    Razão social / Nome
                  </Label>
                  <Input
                    id="winLegalName"
                    value={legalName}
                    onChange={(e) => setLegalName(e.target.value)}
                    className="bg-card"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="winTradeName" className="text-xs">
                    Nome fantasia
                  </Label>
                  <Input
                    id="winTradeName"
                    value={tradeName}
                    onChange={(e) => setTradeName(e.target.value)}
                    className="bg-card"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="winEmail" className="text-xs">
                    E-mail
                  </Label>
                  <Input
                    id="winEmail"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="bg-card"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="winPhone" className="text-xs">
                    Telefone
                  </Label>
                  <Input
                    id="winPhone"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="bg-card"
                  />
                </div>
              </div>
            </div>
          )}

          {error ? (
            <p className="rounded-md bg-destructive/10 px-3 py-2 text-xs font-medium text-destructive">
              {error}
            </p>
          ) : null}

          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={isPending}
            >
              Cancelar
            </Button>
            <Button type="submit" disabled={isPending} className="bg-success text-primary-foreground hover:bg-success/90">
              {isPending ? "Confirmando..." : "Confirmar Venda Ganha"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

type LoseOpportunityDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  opportunity: {
    id: string;
    title: string;
    version: number;
  };
  lossReasons: Array<{ id: string; name: string }>;
  onSuccess?: () => void;
};

export function LoseOpportunityDialog({
  open,
  onOpenChange,
  opportunity,
  lossReasons,
  onSuccess,
}: LoseOpportunityDialogProps) {
  const [isPending, startTransition] = useTransition();
  const [lossReasonId, setLossReasonId] = useState(lossReasons[0]?.id ?? "");
  const [lossNotes, setLossNotes] = useState("");
  const [error, setError] = useState<string | null>(null);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!lossReasonId) {
      setError("Selecione o motivo da perda.");
      return;
    }

    startTransition(async () => {
      const res = await loseOpportunityAction({
        opportunityId: opportunity.id,
        version: opportunity.version,
        lossReasonId,
        lossNotes: lossNotes.trim() || null,
      });
      if (!res.success) {
        setError(res.error);
        return;
      }
      onOpenChange(false);
      onSuccess?.();
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-destructive">
            <XCircleIcon className="size-5" aria-hidden="true" />
            Marcar como Perdida
          </DialogTitle>
          <DialogDescription>
            {opportunity.title} — o motivo alimenta os indicadores comerciais. Você poderá reabrir
            depois preservando o histórico.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="lossReason">Motivo principal *</Label>
            <Select value={lossReasonId} onValueChange={setLossReasonId}>
              <SelectTrigger id="lossReason">
                <SelectValue placeholder="Selecione um motivo..." />
              </SelectTrigger>
              <SelectContent>
                {lossReasons.map((r) => (
                  <SelectItem key={r.id} value={r.id}>
                    {r.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="lossNotes">Detalhes / aprendizado (opcional)</Label>
            <textarea
              id="lossNotes"
              rows={3}
              value={lossNotes}
              onChange={(e) => setLossNotes(e.target.value)}
              placeholder="Ex.: Cliente achou prazo de entrega longo ou fechou com concorrente X..."
              className="w-full rounded-md border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
            />
          </div>

          {error ? (
            <p className="rounded-md bg-destructive/10 px-3 py-2 text-xs font-medium text-destructive">
              {error}
            </p>
          ) : null}

          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={isPending}
            >
              Cancelar
            </Button>
            <Button type="submit" variant="destructive" disabled={isPending}>
              {isPending ? "Salvando..." : "Confirmar Perda"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
