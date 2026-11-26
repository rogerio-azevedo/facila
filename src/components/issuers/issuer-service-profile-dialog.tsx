"use client";

import { ChevronDownIcon, ChevronUpIcon, SparklesIcon } from "lucide-react";
import { useState, useTransition } from "react";

import { saveIssuerServiceProfileAction } from "@/actions/issuer-service-profiles";
import {
  searchNationalServiceCodesAction,
  suggestTaxProfileForCnaeAction,
} from "@/actions/reference-data";
import { AsyncCombobox, CnaeCombobox } from "@/components/issuers/async-combobox";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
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
import { resolveProfileFormNbsCode } from "@/lib/cnae-nbs-hints";
import { formatCnaeLine, stripCnaeCodePrefix } from "@/lib/format-cnae";
import { formatNbsCode, isDerivedNbsCode, normalizeNbsCode } from "@/lib/format-nbs";
import {
  FIN_NFSE_OPTIONS,
  IND_DEST_OPTIONS,
  IND_FINAL_OPTIONS,
  ISSQN_CST_OPTIONS,
} from "@/lib/nfse-tributacao-options";
import { parsePercent } from "@/lib/parse-percent";
import type { IssuerServiceProfileInput } from "@/schemas/issuer-service-profiles";
import type { IssuerServiceProfileListItem } from "@/server/dal/issuer-service-profiles";

export type ProfileFormState = {
  name: string;
  description: string;
  cnaeCode: string;
  cnaeLabel: string;
  nationalServiceCode: string;
  nationalServiceLabel: string;
  issRate: string;
  issRetained: boolean;
  issqnCst: string;
  municipalTaxCode: string;
  nbsCode: string;
  pTotTribSn: string;
  cClassTrib: string;
  cIndOp: string;
  indDest: string;
  finNfse: string;
  indFinal: string;
  isDefault: boolean;
  suggestionHint?: string;
};

export const emptyProfileForm: ProfileFormState = {
  name: "",
  description: "",
  cnaeCode: "",
  cnaeLabel: "",
  nationalServiceCode: "",
  nationalServiceLabel: "",
  issRate: "2.00",
  issRetained: false,
  issqnCst: "000",
  municipalTaxCode: "",
  nbsCode: "",
  pTotTribSn: "",
  cClassTrib: "000001",
  cIndOp: "050101",
  indDest: "0",
  finNfse: "0",
  indFinal: "1",
  isDefault: false,
};

export function profileToForm(profile: IssuerServiceProfileListItem): ProfileFormState {
  return {
    name: profile.name,
    description: profile.description ?? "",
    cnaeCode: profile.cnaeCode,
    cnaeLabel: formatCnaeLine(profile.cnaeCode, profile.cnaeDescription ?? profile.cnaeCode),
    nationalServiceCode: profile.nationalServiceCode,
    nationalServiceLabel: profile.nationalServiceCode,
    issRate: Number(profile.issRate).toFixed(2),
    issRetained: profile.issRetained,
    issqnCst: profile.issqnCst,
    municipalTaxCode: profile.municipalTaxCode ?? "",
    nbsCode: resolveProfileFormNbsCode(
      profile.nbsCode,
      profile.nationalServiceCode,
      profile.cnaeCode,
    ),
    pTotTribSn: profile.pTotTribSn != null ? Number(profile.pTotTribSn).toFixed(2) : "",
    cClassTrib: profile.cClassTrib ?? "000001",
    cIndOp: profile.cIndOp ?? "050101",
    indDest: profile.indDest ?? "0",
    finNfse: profile.finNfse ?? "0",
    indFinal: profile.indFinal ?? "1",
    isDefault: profile.isDefault,
  };
}

export function profileFormToInput(form: ProfileFormState): IssuerServiceProfileInput {
  return {
    name: form.name || form.cnaeLabel,
    description: form.description,
    cnaeCode: form.cnaeCode,
    nationalServiceCode: form.nationalServiceCode,
    issRate: Number(form.issRate.replace(",", ".")),
    issRetained: form.issRetained,
    issqnCst: form.issqnCst,
    municipalTaxCode: form.municipalTaxCode,
    nbsCode: normalizeNbsCode(form.nbsCode),
    pTotTribSn: parsePercent(form.pTotTribSn),
    cClassTrib: form.cClassTrib,
    cIndOp: form.cIndOp,
    indDest: form.indDest,
    finNfse: form.finNfse,
    indFinal: form.indFinal,
    isDefault: form.isDefault,
  };
}

export function buildProfileFormFromCadastroActivity(activity: {
  cTribMun: string;
  xTribMun?: string;
  pAliq?: string;
}): ProfileFormState {
  const issRate =
    activity.pAliq && !Number.isNaN(Number(activity.pAliq))
      ? Number(activity.pAliq).toFixed(2)
      : emptyProfileForm.issRate;

  return {
    ...emptyProfileForm,
    name: activity.xTribMun ?? `Atividade ISS ${activity.cTribMun}`,
    municipalTaxCode: activity.cTribMun,
    issRate,
  };
}

export async function buildProfileFormForCnae(
  cnae: {
    code: string;
    label: string;
    isPrimary?: boolean;
  },
  opSimpNac?: "1" | "2" | "3",
): Promise<ProfileFormState> {
  const cleanDescription = stripCnaeCodePrefix(cnae.code, cnae.label);
  const cnaeLabel = formatCnaeLine(cnae.code, cleanDescription);
  const suggestion = await suggestTaxProfileForCnaeAction({
    cnaeCode: cnae.code,
    cnaeDescription: cleanDescription,
    opSimpNac,
  });

  return {
    ...emptyProfileForm,
    name: cleanDescription.slice(0, 120),
    cnaeCode: cnae.code,
    cnaeLabel,
    nationalServiceCode: suggestion.nationalServiceCode,
    nationalServiceLabel:
      suggestion.nationalServiceCode && suggestion.nationalServiceDescription
        ? `${suggestion.nationalServiceCode} — ${suggestion.nationalServiceDescription}`
        : suggestion.nationalServiceCode,
    issRate: suggestion.suggestedIssRate.toFixed(2),
    pTotTribSn:
      suggestion.suggestedPTotTribSn !== undefined
        ? suggestion.suggestedPTotTribSn.toFixed(2)
        : "",
    nbsCode: resolveProfileFormNbsCode(
      suggestion.nbsCode,
      suggestion.nationalServiceCode,
      cnae.code,
    ),
    isDefault: cnae.isPrimary ?? false,
    suggestionHint:
      suggestion.simplesAnexoExplanation ??
      (suggestion.nationalServiceCode
        ? "Enquadramento LC 116 preenchido automaticamente a partir do CNAE."
        : undefined),
  };
}

type IssuerServiceProfileDialogProps = {
  issuerId?: string;
  profileId?: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  profile?: IssuerServiceProfileListItem | null;
  initialForm?: ProfileFormState | null;
  lockCnae?: boolean;
  opSimpNac?: "1" | "2" | "3";
  showSimplesFields?: boolean;
  requirePTotTribSn?: boolean;
  onDraftSave?: (form: ProfileFormState) => void;
  onSaved?: () => void;
};

export function IssuerServiceProfileDialog(props: IssuerServiceProfileDialogProps) {
  const { open, onOpenChange, profile = null, initialForm = null, profileId = null } = props;
  const formKey = `${profileId ?? profile?.id ?? "new"}:${initialForm?.cnaeCode ?? ""}:${open ? "open" : "closed"}`;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {open ? <IssuerServiceProfileDialogBody key={formKey} {...props} /> : null}
    </Dialog>
  );
}

function IssuerServiceProfileDialogBody({
  issuerId,
  profileId = null,
  onOpenChange,
  profile = null,
  initialForm = null,
  lockCnae = false,
  opSimpNac,
  showSimplesFields = false,
  requirePTotTribSn = false,
  onDraftSave,
  onSaved,
}: IssuerServiceProfileDialogProps) {
  const [form, setForm] = useState<ProfileFormState>(() =>
    initialForm ?? (profile ? profileToForm(profile) : emptyProfileForm),
  );
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const resolvedOpSimpNac: "1" | "2" | "3" =
    opSimpNac ?? (requirePTotTribSn ? "3" : showSimplesFields ? "2" : "1");

  async function handleCnaeSelect(option: { value: string; label: string; description?: string }) {
    const next = await buildProfileFormForCnae(
      { code: option.value, label: option.description ?? option.label },
      resolvedOpSimpNac,
    );

    setForm((prev) => ({
      ...next,
      name: prev.name || next.name,
      description: prev.description,
      issRetained: prev.issRetained,
      issqnCst: prev.issqnCst,
      municipalTaxCode: prev.municipalTaxCode || next.municipalTaxCode,
      pTotTribSn: prev.pTotTribSn || next.pTotTribSn,
      cClassTrib: prev.cClassTrib || next.cClassTrib,
      cIndOp: prev.cIndOp || next.cIndOp,
      indDest: prev.indDest,
      finNfse: prev.finNfse,
      indFinal: prev.indFinal,
      isDefault: prev.isDefault,
      nbsCode: next.nbsCode || prev.nbsCode,
    }));
  }

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    startTransition(async () => {
      if (!issuerId) {
        onDraftSave?.(form);
        onOpenChange(false);
        return;
      }

      const result = await saveIssuerServiceProfileAction(
        issuerId,
        profileId ?? profile?.id ?? null,
        profileFormToInput(form),
      );

      if (result.errors) {
        setMessage(Object.values(result.errors).flat().join(", "));
        return;
      }

      if (result.message) {
        setMessage(result.message);
        return;
      }

      onSaved?.();
      onOpenChange(false);
    });
  }

  const nbsDisplay = form.nbsCode
    ? formatNbsCode(form.nbsCode.replace(/\D/g, "").padStart(9, "0"))
    : "";
  const isEditing = Boolean(profileId ?? profile?.id ?? initialForm);

  return (
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{isEditing ? "Ajustar tributação" : "Nova tributação"}</DialogTitle>
          <DialogDescription>
            Escolha o CNAE do serviço para calcularmos o código nacional e as alíquotas
            automaticamente.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="grid gap-4 md:grid-cols-2">
          {/* 1. CNAE primeiro — ele calcula o resto automaticamente */}
          {lockCnae ? (
            <div className="space-y-2 md:col-span-2">
              <Label htmlFor="cnae-code">Atividade (CNAE)</Label>
              <Input id="cnae-code" value={form.cnaeLabel || form.cnaeCode} readOnly />
            </div>
          ) : (
            <div className="md:col-span-2">
              <CnaeCombobox
                label="Atividade (CNAE)"
                value={form.cnaeCode}
                displayValue={form.cnaeLabel}
                onSelect={handleCnaeSelect}
              />
            </div>
          )}

          {form.suggestionHint ? (
            <div className="flex items-center gap-2 rounded-md border bg-accent/60 px-3 py-2 text-xs text-accent-foreground md:col-span-2">
              <SparklesIcon className="size-3.5 shrink-0 text-primary" />
              <span>{form.suggestionHint}</span>
            </div>
          ) : null}

          <div className="space-y-2 md:col-span-2">
            <Label htmlFor="profile-name">Nome do serviço</Label>
            <Input
              id="profile-name"
              value={form.name}
              onChange={(event) => setForm((prev) => ({ ...prev, name: event.target.value }))}
              placeholder="Ex.: Consultoria empresarial ou Serviços de beleza"
              required
            />
          </div>

          <div className="md:col-span-2">
            <AsyncCombobox
              label="Código de serviço (LC 116 / Padrão Nacional)"
              placeholder="Busque pelo código ou descrição do serviço"
              value={form.nationalServiceCode}
              displayValue={form.nationalServiceLabel}
              searchAction={async (query) => {
                const rows = await searchNationalServiceCodesAction({ q: query, limit: 20 });
                return rows.map((row) => ({
                  value: row.code,
                  label: row.code,
                  description: row.description,
                }));
              }}
              onSelect={(option) => {
                setForm((prev) => {
                  const nbsFromOption = normalizeNbsCode(option.nbsCode);
                  const keepNbs =
                    prev.nbsCode && !isDerivedNbsCode(prev.nbsCode, option.value);

                  return {
                    ...prev,
                    nationalServiceCode: option.value,
                    nationalServiceLabel: option.description
                      ? `${option.value} — ${option.description}`
                      : option.value,
                    nbsCode: keepNbs
                      ? prev.nbsCode
                      : nbsFromOption && !isDerivedNbsCode(nbsFromOption, option.value)
                        ? nbsFromOption
                        : resolveProfileFormNbsCode(undefined, option.value, prev.cnaeCode),
                  };
                });
              }}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="iss-rate">Alíquota ISS (%)</Label>
            <Input
              id="iss-rate"
              type="number"
              step="0.01"
              min="0"
              max="100"
              value={form.issRate}
              onChange={(event) => setForm((prev) => ({ ...prev, issRate: event.target.value }))}
              required
            />
            <p className="text-xs text-muted-foreground">
              Alíquota de ISS da atividade no seu município (geralmente 2% a 5%).
            </p>
          </div>

          {showSimplesFields ? (
            <div className="space-y-2">
              <Label htmlFor="p-tot-trib-sn">
                Alíquota do Simples Nacional (%)
                {requirePTotTribSn ? " *" : null}
              </Label>
              <Input
                id="p-tot-trib-sn"
                type="number"
                step="0.01"
                min="0"
                max="100"
                value={form.pTotTribSn}
                onChange={(event) =>
                  setForm((prev) => ({ ...prev, pTotTribSn: event.target.value }))
                }
                required={requirePTotTribSn}
              />
              <p className="text-xs text-muted-foreground">
                Alíquota efetiva aproximada do Simples (ex.: 6,00% no Anexo III). Confira no
                último PGDAS-D se tiver dúvida.
              </p>
            </div>
          ) : null}

          <div className="space-y-2 md:col-span-2">
            <Label htmlFor="profile-description">Descrição padrão na nota (opcional)</Label>
            <Input
              id="profile-description"
              value={form.description}
              onChange={(event) =>
                setForm((prev) => ({ ...prev, description: event.target.value }))
              }
              placeholder="Texto sugerido automaticamente ao emitir NFS-e com este perfil"
            />
          </div>

          <div className="flex flex-wrap gap-x-6 gap-y-2 md:col-span-2">
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={form.issRetained}
                onChange={(event) =>
                  setForm((prev) => ({ ...prev, issRetained: event.target.checked }))
                }
              />
              ISS retido pelo tomador
            </label>

            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={form.isDefault}
                onChange={(event) =>
                  setForm((prev) => ({ ...prev, isDefault: event.target.checked }))
                }
              />
              Usar como tributação padrão
            </label>
          </div>

          {/* Configurações fiscais avançadas recolhidas por padrão */}
          <div className="rounded-lg border bg-muted/30 md:col-span-2">
            <button
              type="button"
              className="flex w-full items-center justify-between px-4 py-3 text-left text-xs font-medium text-muted-foreground hover:text-foreground"
              onClick={() => setShowAdvanced((prev) => !prev)}
            >
              <span>
                Configurações fiscais avançadas (NBS, IBS/CBS e código municipal)
                {!showAdvanced ? (
                  <span className="ml-2 font-normal text-muted-foreground">
                    · {form.nbsCode ? `NBS ${form.nbsCode}` : "Padrão automático"} · CST{" "}
                    {form.issqnCst}
                  </span>
                ) : null}
              </span>
              {showAdvanced ? (
                <ChevronUpIcon className="size-4 shrink-0" />
              ) : (
                <ChevronDownIcon className="size-4 shrink-0" />
              )}
            </button>

            {showAdvanced ? (
              <div className="grid gap-4 border-t px-4 py-4 md:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="nbs-code">NBS (cNBS)</Label>
                  <Input
                    id="nbs-code"
                    value={form.nbsCode}
                    onChange={(event) =>
                      setForm((prev) => ({
                        ...prev,
                        nbsCode: event.target.value.replace(/\D/g, "").slice(0, 9),
                      }))
                    }
                    placeholder="Ex.: 122021000"
                    inputMode="numeric"
                    autoComplete="off"
                    maxLength={9}
                  />
                  {nbsDisplay ? (
                    <p className="text-xs text-muted-foreground">Formato: {nbsDisplay}</p>
                  ) : null}
                </div>

                <div className="space-y-2">
                  <Label htmlFor="municipal-tax-code">Código ISS municipal (cTribMun)</Label>
                  <Input
                    id="municipal-tax-code"
                    value={form.municipalTaxCode}
                    onChange={(event) =>
                      setForm((prev) => ({
                        ...prev,
                        municipalTaxCode: event.target.value.replace(/\D/g, "").slice(0, 7),
                      }))
                    }
                    placeholder="Opcional"
                    inputMode="numeric"
                    maxLength={7}
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="issqn-cst">CST ISSQN</Label>
                  <Select
                    value={form.issqnCst}
                    onValueChange={(value) => setForm((prev) => ({ ...prev, issqnCst: value }))}
                  >
                    <SelectTrigger id="issqn-cst">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {ISSQN_CST_OPTIONS.map((option) => (
                        <SelectItem key={option.value} value={option.value}>
                          {option.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="c-class-trib">Classificação IBS/CBS (cClassTrib)</Label>
                  <Input
                    id="c-class-trib"
                    value={form.cClassTrib}
                    onChange={(event) =>
                      setForm((prev) => ({ ...prev, cClassTrib: event.target.value }))
                    }
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="c-ind-op">Indicador de operação (cIndOp)</Label>
                  <Input
                    id="c-ind-op"
                    value={form.cIndOp}
                    onChange={(event) =>
                      setForm((prev) => ({ ...prev, cIndOp: event.target.value }))
                    }
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="ind-dest">Destinatário (indDest)</Label>
                  <Select
                    value={form.indDest}
                    onValueChange={(value) => setForm((prev) => ({ ...prev, indDest: value }))}
                  >
                    <SelectTrigger id="ind-dest">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {IND_DEST_OPTIONS.map((option) => (
                        <SelectItem key={option.value} value={option.value}>
                          {option.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="fin-nfse">Finalidade (finNFSe)</Label>
                  <Select
                    value={form.finNfse}
                    onValueChange={(value) => setForm((prev) => ({ ...prev, finNfse: value }))}
                  >
                    <SelectTrigger id="fin-nfse">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {FIN_NFSE_OPTIONS.map((option) => (
                        <SelectItem key={option.value} value={option.value}>
                          {option.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="ind-final">Consumidor final (indFinal)</Label>
                  <Select
                    value={form.indFinal}
                    onValueChange={(value) => setForm((prev) => ({ ...prev, indFinal: value }))}
                  >
                    <SelectTrigger id="ind-final">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {IND_FINAL_OPTIONS.map((option) => (
                        <SelectItem key={option.value} value={option.value}>
                          {option.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
            ) : null}
          </div>

          {message ? <p className="text-sm text-destructive md:col-span-2">{message}</p> : null}

          <DialogFooter className="md:col-span-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancelar
            </Button>
            <Button type="submit" disabled={pending}>
              {pending ? "Salvando…" : isEditing ? "Salvar alterações" : "Adicionar tributação"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
  );
}
