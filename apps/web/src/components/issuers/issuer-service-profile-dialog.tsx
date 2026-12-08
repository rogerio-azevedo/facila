"use client";

import { ChevronDownIcon, ChevronUpIcon, SparklesIcon } from "lucide-react";
import { useState, useTransition } from "react";

import { listIbsCbsPresumedCreditsAction } from "@/actions/ibs-cbs-presumed-credits";
import { searchIbsCbsTaxClassificationsAction } from "@/actions/ibs-cbs-tax-classifications";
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
  IBS_CBS_CST_OPTIONS,
  IND_DEST_OPTIONS,
  IND_FINAL_OPTIONS,
  normalizeIbsCbsCst,
  PIS_COFINS_CST_OPTIONS,
  TRIB_ISSQN_OPTIONS,
} from "@/lib/nfse-tributacao-options";
import { parsePercent } from "@/lib/parse-percent";
import type { IssuerServiceProfileInput } from "@/schemas/issuer-service-profiles";
import type { IbsCbsPresumedCreditRecord } from "@/server/dal/ibs-cbs-presumed-credits";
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
  tribIssqn: "1" | "2" | "3" | "4";
  issqnCst: string;
  ibsCbsCst: string;
  municipalTaxCode: string;
  nbsCode: string;
  pTotTribSn: string;
  pTotTribFed: string;
  pTotTribEst: string;
  pTotTribMun: string;
  irrfRetained: boolean;
  irrfRate: string;
  csrfRetained: boolean;
  pisRetainedRate: string;
  cofinsRetainedRate: string;
  csllRetainedRate: string;
  inssRetained: boolean;
  inssRate: string;
  pisCofinsCst: string;
  emitOwnPisCofins: boolean;
  cClassTrib: string;
  cClassTribLabel: string;
  cIndOp: string;
  cCredPres: string;
  pDifUf: string;
  pDifMun: string;
  pDifCbs: string;
  cstReg: string;
  cClassTribReg: string;
  allowBcAdjustment: boolean;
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
  tribIssqn: "1",
  issqnCst: "000",
  ibsCbsCst: "000",
  municipalTaxCode: "",
  nbsCode: "",
  pTotTribSn: "",
  pTotTribFed: "",
  pTotTribEst: "",
  pTotTribMun: "",
  irrfRetained: false,
  irrfRate: "",
  csrfRetained: false,
  pisRetainedRate: "",
  cofinsRetainedRate: "",
  csllRetainedRate: "",
  inssRetained: false,
  inssRate: "",
  pisCofinsCst: "00",
  emitOwnPisCofins: false,
  cClassTrib: "000001",
  cClassTribLabel: "000001",
  cIndOp: "050101",
  cCredPres: "",
  pDifUf: "",
  pDifMun: "",
  pDifCbs: "",
  cstReg: "",
  cClassTribReg: "",
  allowBcAdjustment: false,
  indDest: "0",
  finNfse: "0",
  indFinal: "1",
  isDefault: false,
};

const DEFAULT_CLASS_TRIB_BY_CST: Record<string, string> = {
  "000": "000001",
  "200": "200052",
  "400": "",
  "410": "410001",
  "510": "510001",
  "550": "550001",
};

function formatNumericField(value: string | number | null | undefined): string {
  if (value === null || value === undefined || value === "") {
    return "";
  }
  const parsed = Number(value);
  return Number.isNaN(parsed) ? "" : parsed.toFixed(2);
}

function normalizeTribIssqn(value: string | null | undefined): "1" | "2" | "3" | "4" {
  if (value === "1" || value === "2" || value === "3" || value === "4") {
    return value;
  }
  return "1";
}

export function profileToForm(profile: IssuerServiceProfileListItem): ProfileFormState {
  const cClassTrib = profile.cClassTrib ?? "000001";
  const resolvedCst = normalizeIbsCbsCst(profile.ibsCbsCst ?? profile.issqnCst, cClassTrib);

  return {
    name: profile.name,
    description: profile.description ?? "",
    cnaeCode: profile.cnaeCode,
    cnaeLabel: formatCnaeLine(profile.cnaeCode, profile.cnaeDescription ?? profile.cnaeCode),
    nationalServiceCode: profile.nationalServiceCode,
    nationalServiceLabel: profile.nationalServiceCode,
    issRate: Number(profile.issRate).toFixed(2),
    issRetained: profile.issRetained,
    tribIssqn: normalizeTribIssqn(profile.tribIssqn),
    issqnCst: resolvedCst,
    ibsCbsCst: resolvedCst,
    municipalTaxCode: profile.municipalTaxCode ?? "",
    nbsCode: resolveProfileFormNbsCode(
      profile.nbsCode,
      profile.nationalServiceCode,
      profile.cnaeCode,
    ),
    pTotTribSn: formatNumericField(profile.pTotTribSn),
    pTotTribFed: formatNumericField(profile.pTotTribFed),
    pTotTribEst: formatNumericField(profile.pTotTribEst),
    pTotTribMun: formatNumericField(profile.pTotTribMun),
    irrfRetained: profile.irrfRetained,
    irrfRate: formatNumericField(profile.irrfRate),
    csrfRetained: profile.csrfRetained,
    pisRetainedRate: formatNumericField(profile.pisRetainedRate),
    cofinsRetainedRate: formatNumericField(profile.cofinsRetainedRate),
    csllRetainedRate: formatNumericField(profile.csllRetainedRate),
    inssRetained: profile.inssRetained,
    inssRate: formatNumericField(profile.inssRate),
    pisCofinsCst: profile.pisCofinsCst ?? "00",
    emitOwnPisCofins: profile.emitOwnPisCofins,
    cClassTrib,
    cClassTribLabel: cClassTrib,
    cIndOp: profile.cIndOp ?? "050101",
    cCredPres: profile.cCredPres ?? "",
    pDifUf: formatNumericField(profile.pDifUf),
    pDifMun: formatNumericField(profile.pDifMun),
    pDifCbs: formatNumericField(profile.pDifCbs),
    cstReg: profile.cstReg ?? "",
    cClassTribReg: profile.cClassTribReg ?? "",
    allowBcAdjustment: profile.allowBcAdjustment,
    indDest: profile.indDest ?? "0",
    finNfse: profile.finNfse ?? "0",
    indFinal: profile.indFinal ?? "1",
    isDefault: profile.isDefault,
  };
}

export function profileFormToInput(form: ProfileFormState): IssuerServiceProfileInput {
  const resolvedCst = normalizeIbsCbsCst(form.ibsCbsCst || form.issqnCst, form.cClassTrib);

  return {
    name: form.name || form.cnaeLabel,
    description: form.description,
    cnaeCode: form.cnaeCode,
    nationalServiceCode: form.nationalServiceCode,
    issRate: Number(form.issRate.replace(",", ".")),
    issRetained: form.issRetained,
    tribIssqn: form.tribIssqn,
    issqnCst: resolvedCst,
    ibsCbsCst: resolvedCst,
    municipalTaxCode: form.municipalTaxCode,
    nbsCode: normalizeNbsCode(form.nbsCode),
    pTotTribSn: parsePercent(form.pTotTribSn),
    pTotTribFed: parsePercent(form.pTotTribFed),
    pTotTribEst: parsePercent(form.pTotTribEst),
    pTotTribMun: parsePercent(form.pTotTribMun),
    irrfRetained: form.irrfRetained,
    irrfRate: parsePercent(form.irrfRate),
    csrfRetained: form.csrfRetained,
    pisRetainedRate: parsePercent(form.pisRetainedRate),
    cofinsRetainedRate: parsePercent(form.cofinsRetainedRate),
    csllRetainedRate: parsePercent(form.csllRetainedRate),
    inssRetained: form.inssRetained,
    inssRate: parsePercent(form.inssRate),
    pisCofinsCst: form.pisCofinsCst || "00",
    emitOwnPisCofins: form.emitOwnPisCofins,
    cClassTrib: form.cClassTrib || undefined,
    cIndOp: form.cIndOp || undefined,
    cCredPres: form.cCredPres || undefined,
    pDifUf: parsePercent(form.pDifUf),
    pDifMun: parsePercent(form.pDifMun),
    pDifCbs: parsePercent(form.pDifCbs),
    cstReg: form.cstReg || undefined,
    cClassTribReg: form.cClassTribReg || undefined,
    allowBcAdjustment: form.allowBcAdjustment,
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

  const hintParts = [
    suggestion.simplesAnexoExplanation,
    suggestion.suggestedIbsCbsHint,
    !suggestion.simplesAnexoExplanation && suggestion.nationalServiceCode
      ? "Enquadramento LC 116 preenchido automaticamente a partir do CNAE."
      : undefined,
  ].filter(Boolean);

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
    pTotTribFed:
      suggestion.suggestedPTotTribFed !== undefined
        ? suggestion.suggestedPTotTribFed.toFixed(2)
        : "",
    pTotTribEst: suggestion.suggestedPTotTribFed !== undefined ? "0.00" : "",
    irrfRate:
      suggestion.suggestedIrrfRate !== undefined
        ? suggestion.suggestedIrrfRate.toFixed(2)
        : "",
    inssRate:
      suggestion.suggestedInssRate !== undefined
        ? suggestion.suggestedInssRate.toFixed(2)
        : "",
    ibsCbsCst: suggestion.suggestedIbsCbsCst,
    issqnCst: suggestion.suggestedIbsCbsCst,
    cClassTrib: suggestion.suggestedCClassTrib,
    cClassTribLabel: suggestion.suggestedCClassTrib,
    nbsCode: resolveProfileFormNbsCode(
      suggestion.nbsCode,
      suggestion.nationalServiceCode,
      cnae.code,
    ),
    isDefault: cnae.isPrimary ?? false,
    suggestionHint: hintParts.length > 0 ? hintParts.join(" · ") : undefined,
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
  defaultIsDefault?: boolean;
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
  defaultIsDefault = false,
  onDraftSave,
  onSaved,
}: IssuerServiceProfileDialogProps) {
  const [form, setForm] = useState<ProfileFormState>(() =>
    initialForm ??
    (profile ? profileToForm(profile) : { ...emptyProfileForm, isDefault: defaultIsDefault }),
  );
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [presumedCredits, setPresumedCredits] = useState<IbsCbsPresumedCreditRecord[]>([]);
  const [presumedCreditsLoaded, setPresumedCreditsLoaded] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const resolvedOpSimpNac: "1" | "2" | "3" =
    opSimpNac ?? (requirePTotTribSn ? "3" : showSimplesFields ? "2" : "1");
  const isNormalRegime = resolvedOpSimpNac === "1";

  function handleToggleAdvanced() {
    const nextOpen = !showAdvanced;
    setShowAdvanced(nextOpen);
    if (nextOpen && !presumedCreditsLoaded) {
      setPresumedCreditsLoaded(true);
      void listIbsCbsPresumedCreditsAction({ limit: 20 })
        .then((rows) => setPresumedCredits(rows))
        .catch(() => {
          setPresumedCreditsLoaded(false);
        });
    }
  }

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
      tribIssqn: prev.tribIssqn,
      ibsCbsCst: next.ibsCbsCst || prev.ibsCbsCst,
      issqnCst: next.ibsCbsCst || prev.issqnCst,
      municipalTaxCode: prev.municipalTaxCode || next.municipalTaxCode,
      pTotTribSn: prev.pTotTribSn || next.pTotTribSn,
      pTotTribFed: prev.pTotTribFed || next.pTotTribFed,
      pTotTribEst: prev.pTotTribEst || next.pTotTribEst,
      pTotTribMun: prev.pTotTribMun || next.pTotTribMun,
      irrfRetained: prev.irrfRetained,
      irrfRate: prev.irrfRate || next.irrfRate,
      csrfRetained: prev.csrfRetained,
      pisRetainedRate: prev.pisRetainedRate,
      cofinsRetainedRate: prev.cofinsRetainedRate,
      csllRetainedRate: prev.csllRetainedRate,
      inssRetained: prev.inssRetained,
      inssRate: prev.inssRate || next.inssRate,
      pisCofinsCst: prev.pisCofinsCst,
      emitOwnPisCofins: prev.emitOwnPisCofins,
      cClassTrib: next.cClassTrib || prev.cClassTrib,
      cClassTribLabel: next.cClassTribLabel || prev.cClassTribLabel,
      cIndOp: prev.cIndOp || next.cIndOp,
      cCredPres: prev.cCredPres,
      pDifUf: prev.pDifUf,
      pDifMun: prev.pDifMun,
      pDifCbs: prev.pDifCbs,
      cstReg: prev.cstReg,
      cClassTribReg: prev.cClassTribReg,
      allowBcAdjustment: prev.allowBcAdjustment,
      indDest: prev.indDest,
      finNfse: prev.finNfse,
      indFinal: prev.indFinal,
      isDefault: prev.isDefault,
      nbsCode: next.nbsCode || prev.nbsCode,
    }));
  }

  function handleIbsCbsCstChange(nextCst: string) {
    setForm((prev) => {
      const currentMatches = prev.cClassTrib.startsWith(nextCst);
      const fallbackClassTrib = DEFAULT_CLASS_TRIB_BY_CST[nextCst] ?? "";
      return {
        ...prev,
        ibsCbsCst: nextCst,
        issqnCst: nextCst,
        cClassTrib: currentMatches ? prev.cClassTrib : fallbackClassTrib,
        cClassTribLabel: currentMatches ? prev.cClassTribLabel : fallbackClassTrib,
      };
    });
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

          {isNormalRegime ? (
            <>
              <div className="space-y-3 rounded-lg border bg-muted/20 p-3.5 md:col-span-2">
                <div className="space-y-0.5">
                  <p className="text-xs font-semibold text-foreground">
                    Tributos aproximados — Lei da Transparência (%)
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Exigido na NFS-e de empresas não optantes (regra E0713). Se Municipal ficar em
                    branco, usa a alíquota de ISS acima.
                  </p>
                </div>
                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="space-y-1">
                    <Label htmlFor="p-tot-trib-fed" className="text-xs">
                      Federal (%)
                    </Label>
                    <Input
                      id="p-tot-trib-fed"
                      type="number"
                      step="0.01"
                      min="0"
                      max="100"
                      value={form.pTotTribFed}
                      onChange={(event) =>
                        setForm((prev) => ({ ...prev, pTotTribFed: event.target.value }))
                      }
                      placeholder="13.45"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="p-tot-trib-est" className="text-xs">
                      Estadual (%)
                    </Label>
                    <Input
                      id="p-tot-trib-est"
                      type="number"
                      step="0.01"
                      min="0"
                      max="100"
                      value={form.pTotTribEst}
                      onChange={(event) =>
                        setForm((prev) => ({ ...prev, pTotTribEst: event.target.value }))
                      }
                      placeholder="0.00"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="p-tot-trib-mun" className="text-xs">
                      Municipal (%)
                    </Label>
                    <Input
                      id="p-tot-trib-mun"
                      type="number"
                      step="0.01"
                      min="0"
                      max="100"
                      value={form.pTotTribMun}
                      onChange={(event) =>
                        setForm((prev) => ({ ...prev, pTotTribMun: event.target.value }))
                      }
                      placeholder={form.issRate || "2.00"}
                    />
                  </div>
                </div>
              </div>

              <div className="space-y-3 rounded-lg border bg-muted/20 p-3.5 md:col-span-2">
                <div className="space-y-0.5">
                  <p className="text-xs font-semibold text-foreground">
                    Retenções federais padrão (tomador PJ)
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Aplicadas automaticamente em notas PJ → PJ quando o valor da retenção atingir o
                    mínimo legal (R$ 10,00). Dispensadas para tomador PF e, no caso da CSRF, para
                    tomador do Simples Nacional.
                  </p>
                </div>

                <div className="grid gap-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <label className="flex items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        checked={form.irrfRetained}
                        onChange={(event) =>
                          setForm((prev) => ({
                            ...prev,
                            irrfRetained: event.target.checked,
                            irrfRate:
                              event.target.checked && !prev.irrfRate ? "1.50" : prev.irrfRate,
                          }))
                        }
                      />
                      Reter IRRF
                    </label>
                    {form.irrfRetained ? (
                      <div className="flex items-center gap-2">
                        <Label htmlFor="irrf-rate" className="text-xs text-muted-foreground">
                          Alíquota (%)
                        </Label>
                        <Input
                          id="irrf-rate"
                          type="number"
                          step="0.01"
                          min="0"
                          max="100"
                          className="h-8 w-24"
                          value={form.irrfRate}
                          onChange={(event) =>
                            setForm((prev) => ({ ...prev, irrfRate: event.target.value }))
                          }
                          placeholder="1.50"
                        />
                      </div>
                    ) : null}
                  </div>

                  <div className="space-y-2">
                    <label className="flex items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        checked={form.csrfRetained}
                        onChange={(event) =>
                          setForm((prev) => ({ ...prev, csrfRetained: event.target.checked }))
                        }
                      />
                      Reter CSRF — PIS (0,65%) + COFINS (3,00%) + CSLL (1,00%) = 4,65%
                    </label>
                    {form.csrfRetained ? (
                      <div className="grid gap-2 pl-6 sm:grid-cols-3">
                        <div className="space-y-1">
                          <Label htmlFor="pis-ret-rate" className="text-xs text-muted-foreground">
                            PIS retido (%)
                          </Label>
                          <Input
                            id="pis-ret-rate"
                            type="number"
                            step="0.01"
                            min="0"
                            max="100"
                            className="h-8"
                            value={form.pisRetainedRate}
                            onChange={(event) =>
                              setForm((prev) => ({ ...prev, pisRetainedRate: event.target.value }))
                            }
                            placeholder="0.65"
                          />
                        </div>
                        <div className="space-y-1">
                          <Label
                            htmlFor="cofins-ret-rate"
                            className="text-xs text-muted-foreground"
                          >
                            COFINS retido (%)
                          </Label>
                          <Input
                            id="cofins-ret-rate"
                            type="number"
                            step="0.01"
                            min="0"
                            max="100"
                            className="h-8"
                            value={form.cofinsRetainedRate}
                            onChange={(event) =>
                              setForm((prev) => ({
                                ...prev,
                                cofinsRetainedRate: event.target.value,
                              }))
                            }
                            placeholder="3.00"
                          />
                        </div>
                        <div className="space-y-1">
                          <Label htmlFor="csll-ret-rate" className="text-xs text-muted-foreground">
                            CSLL retida (%)
                          </Label>
                          <Input
                            id="csll-ret-rate"
                            type="number"
                            step="0.01"
                            min="0"
                            max="100"
                            className="h-8"
                            value={form.csllRetainedRate}
                            onChange={(event) =>
                              setForm((prev) => ({ ...prev, csllRetainedRate: event.target.value }))
                            }
                            placeholder="1.00"
                          />
                        </div>
                      </div>
                    ) : null}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <label className="flex items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        checked={form.inssRetained}
                        onChange={(event) =>
                          setForm((prev) => ({
                            ...prev,
                            inssRetained: event.target.checked,
                            inssRate:
                              event.target.checked && !prev.inssRate ? "11.00" : prev.inssRate,
                          }))
                        }
                      />
                      Reter INSS / Contribuição Previdenciária (cessão de mão de obra)
                    </label>
                    {form.inssRetained ? (
                      <div className="flex items-center gap-2">
                        <Label htmlFor="inss-rate" className="text-xs text-muted-foreground">
                          Alíquota (%)
                        </Label>
                        <Input
                          id="inss-rate"
                          type="number"
                          step="0.01"
                          min="0"
                          max="100"
                          className="h-8 w-24"
                          value={form.inssRate}
                          onChange={(event) =>
                            setForm((prev) => ({ ...prev, inssRate: event.target.value }))
                          }
                          placeholder="11.00"
                        />
                      </div>
                    ) : null}
                  </div>
                </div>
              </div>
            </>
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

          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 md:col-span-2">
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

            {resolvedOpSimpNac === "3" ? (
              <div className="flex items-center gap-2">
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={form.inssRetained}
                    onChange={(event) =>
                      setForm((prev) => ({
                        ...prev,
                        inssRetained: event.target.checked,
                        inssRate:
                          event.target.checked && !prev.inssRate ? "11.00" : prev.inssRate,
                      }))
                    }
                  />
                  Reter INSS (Anexo IV)
                </label>
                {form.inssRetained ? (
                  <Input
                    aria-label="Alíquota INSS (%)"
                    type="number"
                    step="0.01"
                    min="0"
                    max="100"
                    className="h-7 w-20 text-xs"
                    value={form.inssRate}
                    onChange={(event) =>
                      setForm((prev) => ({ ...prev, inssRate: event.target.value }))
                    }
                    placeholder="11.00"
                  />
                ) : null}
              </div>
            ) : null}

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
              onClick={handleToggleAdvanced}
            >
              <span>
                Configurações fiscais avançadas (NBS, ISSQN, IBS/CBS e PIS/COFINS)
                {!showAdvanced ? (
                  <span className="ml-2 font-normal text-muted-foreground">
                    · {form.nbsCode ? `NBS ${form.nbsCode}` : "Padrão automático"} · IBS/CBS{" "}
                    {form.ibsCbsCst}
                    {form.cClassTrib ? ` / ${form.cClassTrib}` : ""}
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

                <div className="space-y-2 md:col-span-2">
                  <Label htmlFor="trib-issqn">Tributação do ISSQN (tribISSQN)</Label>
                  <Select
                    value={form.tribIssqn}
                    onValueChange={(value) =>
                      setForm((prev) => ({
                        ...prev,
                        tribIssqn: normalizeTribIssqn(value),
                      }))
                    }
                  >
                    <SelectTrigger id="trib-issqn">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {TRIB_ISSQN_OPTIONS.map((option) => (
                        <SelectItem key={option.value} value={option.value}>
                          {option.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-2 md:col-span-2">
                  <Label htmlFor="ibs-cbs-cst">CST IBS/CBS (LC 214/2025)</Label>
                  <Select value={form.ibsCbsCst} onValueChange={handleIbsCbsCstChange}>
                    <SelectTrigger id="ibs-cbs-cst">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {IBS_CBS_CST_OPTIONS.map((option) => (
                        <SelectItem key={option.value} value={option.value}>
                          {option.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="md:col-span-2">
                  <AsyncCombobox
                    label="Classificação tributária IBS/CBS (cClassTrib)"
                    placeholder="Busque por código (ex.: 200052) ou setor (saúde, educação, exportação)"
                    value={form.cClassTrib}
                    displayValue={form.cClassTribLabel || form.cClassTrib}
                    searchAction={async (query) => {
                      const rows = await searchIbsCbsTaxClassificationsAction({
                        q: query,
                        limit: 20,
                      });
                      return rows.map((row) => ({
                        value: row.code,
                        label: `${row.code} — ${row.name}`,
                        description: [
                          `CST ${row.cst}`,
                          Number(row.reductionPercentIbs) > 0
                            ? `Redução IBS ${Number(row.reductionPercentIbs)}%`
                            : null,
                          Number(row.reductionPercentCbs) > 0
                            ? `CBS ${Number(row.reductionPercentCbs)}%`
                            : null,
                          row.legalBasis,
                        ]
                          .filter(Boolean)
                          .join(" · "),
                      }));
                    }}
                    onSelect={(option) => {
                      const prefix = option.value.slice(0, 3);
                      setForm((prev) => ({
                        ...prev,
                        cClassTrib: option.value,
                        cClassTribLabel: option.label,
                        ibsCbsCst: prefix.length === 3 ? prefix : prev.ibsCbsCst,
                        issqnCst: prefix.length === 3 ? prefix : prev.issqnCst,
                      }));
                    }}
                  />
                  <p className="mt-1 text-xs text-muted-foreground">
                    Selecionar a classificação sincroniza automaticamente o CST IBS/CBS (regra
                    E0959). Atual: <span className="font-mono">{form.cClassTrib || "—"}</span>
                  </p>
                </div>

                {form.ibsCbsCst === "510" ? (
                  <div className="grid gap-3 rounded-md border bg-background p-3 md:col-span-2 sm:grid-cols-3">
                    <div className="space-y-1">
                      <Label htmlFor="p-dif-uf" className="text-xs">
                        Diferimento IBS UF (%)
                      </Label>
                      <Input
                        id="p-dif-uf"
                        type="number"
                        step="0.01"
                        min="0"
                        max="100"
                        value={form.pDifUf}
                        onChange={(event) =>
                          setForm((prev) => ({ ...prev, pDifUf: event.target.value }))
                        }
                        placeholder="100.00"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="p-dif-mun" className="text-xs">
                        Diferimento IBS Mun (%)
                      </Label>
                      <Input
                        id="p-dif-mun"
                        type="number"
                        step="0.01"
                        min="0"
                        max="100"
                        value={form.pDifMun}
                        onChange={(event) =>
                          setForm((prev) => ({ ...prev, pDifMun: event.target.value }))
                        }
                        placeholder="100.00"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="p-dif-cbs" className="text-xs">
                        Diferimento CBS (%)
                      </Label>
                      <Input
                        id="p-dif-cbs"
                        type="number"
                        step="0.01"
                        min="0"
                        max="100"
                        value={form.pDifCbs}
                        onChange={(event) =>
                          setForm((prev) => ({ ...prev, pDifCbs: event.target.value }))
                        }
                        placeholder="100.00"
                      />
                    </div>
                  </div>
                ) : null}

                <div className="space-y-2 md:col-span-2">
                  <Label htmlFor="c-cred-pres">Crédito presumido IBS/CBS (cCredPres)</Label>
                  <Select
                    value={form.cCredPres || "__none__"}
                    onValueChange={(value) =>
                      setForm((prev) => ({
                        ...prev,
                        cCredPres: value === "__none__" ? "" : value,
                      }))
                    }
                  >
                    <SelectTrigger id="c-cred-pres">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__none__">Nenhum (padrão)</SelectItem>
                      {presumedCredits.map((credit) => (
                        <SelectItem key={credit.code} value={credit.code}>
                          {credit.code} — {credit.name}
                        </SelectItem>
                      ))}
                      {form.cCredPres &&
                      !presumedCredits.some((credit) => credit.code === form.cCredPres) ? (
                        <SelectItem value={form.cCredPres}>Código {form.cCredPres}</SelectItem>
                      ) : null}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="c-ind-op">Indicador de operação (cIndOp)</Label>
                  <Input
                    id="c-ind-op"
                    value={form.cIndOp}
                    onChange={(event) =>
                      setForm((prev) => ({
                        ...prev,
                        cIndOp: event.target.value.replace(/\D/g, "").slice(0, 6),
                      }))
                    }
                    maxLength={6}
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

                {isNormalRegime ? (
                  <>
                    <div className="space-y-2 md:col-span-2">
                      <Label htmlFor="pis-cofins-cst">CST PIS/COFINS próprio</Label>
                      <Select
                        value={form.pisCofinsCst}
                        onValueChange={(value) =>
                          setForm((prev) => ({ ...prev, pisCofinsCst: value }))
                        }
                      >
                        <SelectTrigger id="pis-cofins-cst">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {PIS_COFINS_CST_OPTIONS.map((option) => (
                            <SelectItem key={option.value} value={option.value}>
                              {option.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    <label className="flex items-center gap-2 text-xs md:col-span-2">
                      <input
                        type="checkbox"
                        checked={form.emitOwnPisCofins}
                        onChange={(event) =>
                          setForm((prev) => ({
                            ...prev,
                            emitOwnPisCofins: event.target.checked,
                            pisCofinsCst:
                              event.target.checked && prev.pisCofinsCst === "00"
                                ? "01"
                                : prev.pisCofinsCst,
                          }))
                        }
                      />
                      Destacar PIS/COFINS próprio na DPS (débito próprio — distinto da CSRF retida)
                    </label>
                  </>
                ) : null}

                <label className="flex items-center gap-2 text-xs md:col-span-2">
                  <input
                    type="checkbox"
                    checked={form.allowBcAdjustment}
                    onChange={(event) =>
                      setForm((prev) => ({ ...prev, allowBcAdjustment: event.target.checked }))
                    }
                  />
                  Permitir exclusão/ajuste de base IBS/CBS (reembolsos, materiais ou repasses)
                </label>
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
