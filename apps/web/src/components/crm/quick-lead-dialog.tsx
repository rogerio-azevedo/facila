"use client";

import { useState, useTransition } from "react";
import { Loader2Icon, PlusIcon, SearchIcon, SparklesIcon } from "lucide-react";

import { lookupCnpjAction } from "@/actions/cnpj";
import { createLeadWithOpportunityAction } from "@/actions/crm-accounts";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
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
import { CRM_ORIGIN_OPTIONS, CRM_SALE_TYPE_LABELS } from "@/lib/crm-helpers";

type QuickLeadDialogProps = {
  pipelines: Array<{ id: string; name: string }>;
  defaultPipelineId: string;
  owners: Array<{ userId: string; name: string }>;
  existingClients: Array<{ id: string; name: string }>;
  canChooseOwner: boolean;
  currentUserId: string;
  triggerLabel?: string;
  triggerVariant?: "default" | "outline" | "secondary";
  triggerSize?: "default" | "sm";
  defaultInbox?: boolean;
};

export function QuickLeadDialog({
  pipelines,
  defaultPipelineId,
  owners,
  existingClients,
  canChooseOwner,
  currentUserId,
  triggerLabel = "Novo lead",
  triggerVariant = "default",
  triggerSize = "sm",
  defaultInbox = false,
}: QuickLeadDialogProps) {
  const [open, setOpen] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [cnpjLoading, setCnpjLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<"new" | "existing_client">("new");

  const [existingClientId, setExistingClientId] = useState("");
  const [name, setName] = useState("");
  const [tradeName, setTradeName] = useState("");
  const [document, setDocument] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [contactName, setContactName] = useState("");
  const [origin, setOrigin] = useState("whatsapp");
  const [title, setTitle] = useState("");
  const [pipelineId, setPipelineId] = useState(defaultPipelineId);
  const [ownerUserId, setOwnerUserId] = useState(currentUserId);
  const [saleType, setSaleType] = useState<
    "product" | "one_time_service" | "recurring_service" | "mixed"
  >("product");
  const [estimatedOneTime, setEstimatedOneTime] = useState("");
  const [estimatedMrr, setEstimatedMrr] = useState("");
  const [isInboxLead, setIsInboxLead] = useState(defaultInbox);
  const [nextActionTitle, setNextActionTitle] = useState("Primeiro contato");
  const [nextActionDate, setNextActionDate] = useState(() => {
    const d = new Date(Date.now() + 2 * 60 * 60 * 1000);
    return d.toISOString().slice(0, 16);
  });

  const [street, setStreet] = useState("");
  const [number, setNumber] = useState("");
  const [neighborhood, setNeighborhood] = useState("");
  const [city, setCity] = useState("");
  const [state, setState] = useState("");
  const [postalCode, setPostalCode] = useState("");
  const [showMore, setShowMore] = useState(false);

  function reset() {
    setError(null);
    setMode("new");
    setExistingClientId("");
    setName("");
    setTradeName("");
    setDocument("");
    setPhone("");
    setEmail("");
    setContactName("");
    setOrigin("whatsapp");
    setTitle("");
    setPipelineId(defaultPipelineId);
    setOwnerUserId(currentUserId);
    setSaleType("product");
    setEstimatedOneTime("");
    setEstimatedMrr("");
    setIsInboxLead(defaultInbox);
    setNextActionTitle("Primeiro contato");
    setStreet("");
    setNumber("");
    setNeighborhood("");
    setCity("");
    setState("");
    setPostalCode("");
    setShowMore(false);
  }

  async function handleLookupCnpj() {
    const digits = document.replace(/\D/g, "");
    if (digits.length !== 14) {
      setError("Informe um CNPJ com 14 dígitos para consulta automática.");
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
      if (!name.trim()) setName(res.data.legalName);
      if (res.data.tradeName) setTradeName(res.data.tradeName);
      if (res.data.email && !email) setEmail(res.data.email);
      if (res.data.phone && !phone) setPhone(res.data.phone);
      if (res.data.address) {
        setStreet(res.data.address.street ?? "");
        setNumber(res.data.address.number ?? "");
        setNeighborhood(res.data.address.neighborhood ?? "");
        setCity(res.data.address.city ?? "");
        setState(res.data.address.state ?? "");
        setPostalCode(res.data.address.postalCode ?? "");
      }
    } finally {
      setCnpjLoading(false);
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    const selectedClient = existingClients.find((c) => c.id === existingClientId);
    const effectiveName = mode === "existing_client" ? selectedClient?.name ?? "" : name.trim();

    if (!effectiveName) {
      setError(
        mode === "existing_client"
          ? "Selecione um cliente existente."
          : "Informe o nome do prospect ou empresa.",
      );
      return;
    }

    startTransition(async () => {
      const res = await createLeadWithOpportunityAction({
        existingClientId: mode === "existing_client" ? existingClientId : null,
        account: {
          name: effectiveName,
          tradeName: tradeName.trim() || null,
          document: document.trim() || null,
          phone: phone.trim() || null,
          email: email.trim() || null,
          origin,
          ownerUserId: canChooseOwner ? (ownerUserId === "unassigned" ? null : ownerUserId) : currentUserId,
        },
        contactName: contactName.trim() || null,
        location:
          street.trim() || city.trim()
            ? {
                label: "Visita",
                street: street.trim() || null,
                number: number.trim() || null,
                neighborhood: neighborhood.trim() || null,
                city: city.trim() || null,
                state: state.trim() || null,
                postalCode: postalCode.trim() || null,
              }
            : undefined,
        opportunity: {
          pipelineId,
          title: title.trim() || `Negócio — ${tradeName.trim() || effectiveName}`,
          saleType,
          isInboxLead,
          estimatedOneTimeAmount: estimatedOneTime ? Number(estimatedOneTime.replace(",", ".")) : null,
          estimatedMrrAmount: estimatedMrr ? Number(estimatedMrr.replace(",", ".")) : null,
          origin,
          ownerUserId: canChooseOwner ? (ownerUserId === "unassigned" ? null : ownerUserId) : currentUserId,
        },
        nextActionTitle: nextActionTitle.trim() || null,
        nextActionDueAt: nextActionDate ? new Date(nextActionDate).toISOString() : null,
      });

      if (!res.success) {
        setError(res.error);
        return;
      }

      setOpen(false);
      reset();
    });
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) reset();
      }}
    >
      <DialogTrigger asChild>
        <Button size={triggerSize} variant={triggerVariant} className="gap-1.5">
          <PlusIcon className="size-4" aria-hidden="true" />
          {triggerLabel}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Novo lead / negociação</DialogTitle>
          <DialogDescription>
            Cadastre em segundos com o mínimo necessário — CPF/CNPJ e dados fiscais ficam para
            quando precisar.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-2 gap-1.5 rounded-lg bg-muted p-1">
            <button
              type="button"
              onClick={() => setMode("new")}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition ${
                mode === "new"
                  ? "bg-card text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              Novo prospect
            </button>
            <button
              type="button"
              onClick={() => setMode("existing_client")}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition ${
                mode === "existing_client"
                  ? "bg-card text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              Cliente da base ERP
            </button>
          </div>

          {mode === "existing_client" ? (
            <div className="space-y-1.5">
              <Label htmlFor="crmExistingClient">Cliente existente</Label>
              <Select value={existingClientId} onValueChange={setExistingClientId}>
                <SelectTrigger id="crmExistingClient">
                  <SelectValue placeholder="Selecione um cliente já cadastrado..." />
                </SelectTrigger>
                <SelectContent>
                  {existingClients.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          ) : (
            <>
              <div className="space-y-1.5">
                <Label htmlFor="crmLeadName">Nome do prospect / empresa *</Label>
                <Input
                  id="crmLeadName"
                  placeholder="Ex.: Padaria Central Ltda ou Maria Oliveira"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                  autoFocus
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="crmLeadPhone">WhatsApp / Telefone</Label>
                  <Input
                    id="crmLeadPhone"
                    placeholder="(11) 99999-9999"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="crmLeadContact">Contato (decisor)</Label>
                  <Input
                    id="crmLeadContact"
                    placeholder="Ex.: Marcos (Gerente)"
                    value={contactName}
                    onChange={(e) => setContactName(e.target.value)}
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="crmLeadCnpj">CPF ou CNPJ (opcional — preenche automático)</Label>
                <div className="flex gap-2">
                  <Input
                    id="crmLeadCnpj"
                    placeholder="Digite o CNPJ e clique na lupa"
                    value={document}
                    onChange={(e) => setDocument(e.target.value)}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handleLookupCnpj}
                    disabled={cnpjLoading}
                    title="Preencher dados automaticamente pela Receita Federal"
                  >
                    {cnpjLoading ? (
                      <Loader2Icon className="size-4 animate-spin" />
                    ) : (
                      <>
                        <SearchIcon className="mr-1 size-3.5" />
                        Buscar
                      </>
                    )}
                  </Button>
                </div>
              </div>
            </>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="crmOppTitle">Título da negociação</Label>
              <Input
                id="crmOppTitle"
                placeholder="Ex.: 3 balanças + contrato mensal"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="crmSaleType">Tipo de venda</Label>
              <Select
                value={saleType}
                onValueChange={(v) =>
                  setSaleType(v as "product" | "one_time_service" | "recurring_service" | "mixed")
                }
              >
                <SelectTrigger id="crmSaleType">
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
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="crmEstOneTime">Valor avulso estimado (R$)</Label>
              <Input
                id="crmEstOneTime"
                type="number"
                step="0.01"
                min="0"
                placeholder="0,00"
                value={estimatedOneTime}
                onChange={(e) => setEstimatedOneTime(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="crmEstMrr">Valor mensal / MRR (R$)</Label>
              <Input
                id="crmEstMrr"
                type="number"
                step="0.01"
                min="0"
                placeholder="0,00"
                value={estimatedMrr}
                onChange={(e) => setEstimatedMrr(e.target.value)}
              />
            </div>
          </div>

          <div className="rounded-lg border border-primary/20 bg-accent/40 p-3 space-y-2.5">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-navy">
              <SparklesIcon className="size-3.5 text-primary" aria-hidden="true" />
              Próxima ação (garante que o lead nunca esfrie)
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              <Input
                placeholder="Ex.: Ligar para qualificar"
                value={nextActionTitle}
                onChange={(e) => setNextActionTitle(e.target.value)}
                className="bg-card text-xs"
              />
              <Input
                type="datetime-local"
                value={nextActionDate}
                onChange={(e) => setNextActionDate(e.target.value)}
                className="bg-card text-xs"
              />
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowMore((prev) => !prev)}
            className="text-xs font-medium text-primary hover:underline"
          >
            {showMore
              ? "Ocultar campos opcionais (origem, funil, endereço)"
              : "+ Mais opções (origem, funil, responsável, endereço de visita)"}
          </button>

          {showMore ? (
            <div className="space-y-3 rounded-lg border bg-muted/25 p-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label className="text-xs">Origem do lead</Label>
                  <Select value={origin} onValueChange={setOrigin}>
                    <SelectTrigger className="bg-card">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {CRM_ORIGIN_OPTIONS.map((opt) => (
                        <SelectItem key={opt.value} value={opt.value}>
                          {opt.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                {pipelines.length > 1 ? (
                  <div className="space-y-1">
                    <Label className="text-xs">Funil</Label>
                    <Select value={pipelineId} onValueChange={setPipelineId}>
                      <SelectTrigger className="bg-card">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {pipelines.map((p) => (
                          <SelectItem key={p.id} value={p.id}>
                            {p.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                ) : null}

                {canChooseOwner ? (
                  <div className="space-y-1">
                    <Label className="text-xs">Responsável</Label>
                    <Select value={ownerUserId} onValueChange={setOwnerUserId}>
                      <SelectTrigger className="bg-card">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="unassigned">Sem responsável (Inbox)</SelectItem>
                        {owners.map((o) => (
                          <SelectItem key={o.userId} value={o.userId}>
                            {o.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                ) : null}

                <div className="space-y-1">
                  <Label className="text-xs">E-mail</Label>
                  <Input
                    type="email"
                    placeholder="contato@empresa.com.br"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="bg-card"
                  />
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs text-foreground">
                <input
                  type="checkbox"
                  checked={isInboxLead}
                  onChange={(e) => setIsInboxLead(e.target.checked)}
                  className="rounded border"
                />
                Salvar primeiro na Inbox de Triagem (antes de entrar no funil)
              </label>

              {mode === "new" ? (
                <div className="space-y-2 border-t pt-2.5">
                  <p className="text-xs font-medium text-muted-foreground">
                    Endereço de visita (para aparecer no Mapa)
                  </p>
                  <div className="grid gap-2 sm:grid-cols-3">
                    <Input
                      placeholder="Rua / Av."
                      value={street}
                      onChange={(e) => setStreet(e.target.value)}
                      className="bg-card sm:col-span-2"
                    />
                    <Input
                      placeholder="Número"
                      value={number}
                      onChange={(e) => setNumber(e.target.value)}
                      className="bg-card"
                    />
                    <Input
                      placeholder="Bairro"
                      value={neighborhood}
                      onChange={(e) => setNeighborhood(e.target.value)}
                      className="bg-card"
                    />
                    <Input
                      placeholder="Cidade"
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      className="bg-card"
                    />
                    <Input
                      placeholder="UF"
                      maxLength={2}
                      value={state}
                      onChange={(e) => setState(e.target.value.toUpperCase())}
                      className="bg-card"
                    />
                  </div>
                </div>
              ) : null}
            </div>
          ) : null}

          {error ? (
            <p className="rounded-md bg-destructive/10 px-3 py-2 text-xs font-medium text-destructive">
              {error}
            </p>
          ) : null}

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setOpen(false)}
              disabled={isPending}
            >
              Cancelar
            </Button>
            <Button type="submit" disabled={isPending}>
              {isPending ? "Salvando..." : "Criar negócio"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
