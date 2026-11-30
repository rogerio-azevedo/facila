"use client";

import {
  CheckCircle2Icon,
  ChevronDownIcon,
  ChevronUpIcon,
  InfoIcon,
  Loader2Icon,
  SparklesIcon,
} from "lucide-react";
import { useEffect, useState, useTransition } from "react";

import {
  resolveIssuerCnpjTaxSuggestionsAction,
  type PublicCnpjCnae,
} from "@/actions/cnpj";
import { saveIssuerServiceProfileAction } from "@/actions/issuer-service-profiles";
import { AsyncCombobox, searchNationalServiceCombobox } from "@/components/issuers/async-combobox";
import { emptyProfileForm } from "@/components/issuers/issuer-service-profile-dialog";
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
import { formatCnaeCode } from "@/lib/format-cnae";
import { parsePercent } from "@/lib/parse-percent";
import { cn } from "@/lib/utils";
import type { IssuerServiceProfileInput } from "@/schemas/issuer-service-profiles";
import type { IssuerServiceProfileListItem } from "@/server/dal/issuer-service-profiles";

type SuggestionRowState = {
  nationalServiceCode: string;
  nationalServiceLabel: string;
  nbsCode: string;
  issRate: string;
  pTotTribSn: string;
  editingCode: boolean;
  error: string | null;
  saved: boolean;
};

type CnpjTaxSetupDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  issuerId: string;
  opSimpNac: "1" | "2" | "3";
  profiles: IssuerServiceProfileListItem[];
  onSaved: () => void;
};

function buildInitialRowState(cnae: PublicCnpjCnae): SuggestionRowState {
  const suggestion = cnae.taxSuggestion;
  const code = suggestion.nationalServiceCode;
  const desc = suggestion.nationalServiceDescription;

  return {
    nationalServiceCode: code,
    nationalServiceLabel: code && desc ? `${code} — ${desc}` : code,
    nbsCode: suggestion.nbsCode,
    issRate: suggestion.suggestedIssRate.toFixed(2),
    pTotTribSn:
      suggestion.suggestedPTotTribSn !== undefined
        ? suggestion.suggestedPTotTribSn.toFixed(2)
        : "",
    editingCode: !code,
    error: null,
    saved: false,
  };
}

function buildInputFromSuggestion(
  cnae: PublicCnpjCnae,
  row: SuggestionRowState,
  isDefault: boolean,
): IssuerServiceProfileInput {
  const suggestion = cnae.taxSuggestion;
  const ibsCbsCst = suggestion.suggestedIbsCbsCst || emptyProfileForm.ibsCbsCst;
  const cClassTrib = suggestion.suggestedCClassTrib || emptyProfileForm.cClassTrib;

  return {
    name: cnae.description.slice(0, 120),
    description: "",
    cnaeCode: cnae.code,
    nationalServiceCode: row.nationalServiceCode,
    issRate: Number(row.issRate.replace(",", ".")),
    issRetained: false,
    tribIssqn: "1",
    issqnCst: ibsCbsCst,
    ibsCbsCst,
    municipalTaxCode: undefined,
    nbsCode: row.nbsCode || undefined,
    pTotTribSn: parsePercent(row.pTotTribSn),
    pTotTribFed: suggestion.suggestedPTotTribFed,
    pTotTribEst: suggestion.suggestedPTotTribFed !== undefined ? 0 : undefined,
    pTotTribMun: undefined,
    irrfRetained: false,
    irrfRate: suggestion.suggestedIrrfRate,
    csrfRetained: false,
    pisRetainedRate: undefined,
    cofinsRetainedRate: undefined,
    csllRetainedRate: undefined,
    inssRetained: false,
    inssRate: suggestion.suggestedInssRate,
    pisCofinsCst: "00",
    emitOwnPisCofins: false,
    cClassTrib,
    cIndOp: emptyProfileForm.cIndOp,
    cCredPres: undefined,
    pDifUf: undefined,
    pDifMun: undefined,
    pDifCbs: undefined,
    cstReg: undefined,
    cClassTribReg: undefined,
    allowBcAdjustment: false,
    indDest: emptyProfileForm.indDest,
    finNfse: emptyProfileForm.finNfse,
    indFinal: emptyProfileForm.indFinal,
    isDefault,
  };
}

export function CnpjTaxSetupDialog({
  open,
  onOpenChange,
  issuerId,
  opSimpNac,
  profiles,
  onSaved,
}: CnpjTaxSetupDialogProps) {
  const requirePTotTribSn = opSimpNac === "3";
  const [resultState, setResultState] = useState<{
    loadedForOpen: boolean;
    error: string | null;
    meta: {
      legalName: string;
      statusText?: string;
      fromPublicRegistry: boolean;
    } | null;
    cnaes: PublicCnpjCnae[];
  }>({
    loadedForOpen: false,
    error: null,
    meta: null,
    cnaes: [],
  });
  const [rows, setRows] = useState<Record<string, SuggestionRowState>>({});
  const [expandedNonService, setExpandedNonService] = useState(false);
  const [promotedNonService, setPromotedNonService] = useState<Record<string, boolean>>({});
  const [savingCode, setSavingCode] = useState<string | null>(null);
  const [bulkSaving, startBulkTransition] = useTransition();
  const [savedAny, setSavedAny] = useState(false);

  const loading = open && !resultState.loadedForOpen;
  const error = resultState.error;
  const meta = resultState.meta;
  const cnaes = resultState.cnaes;

  useEffect(() => {
    if (!open) return;

    let cancelled = false;

    void resolveIssuerCnpjTaxSuggestionsAction(issuerId).then((result) => {
      if (cancelled) return;

      if (!result.success) {
        setResultState({
          loadedForOpen: true,
          error: result.message,
          meta: null,
          cnaes: [],
        });
        return;
      }

      const initialRows: Record<string, SuggestionRowState> = {};
      for (const item of result.cnaes) {
        initialRows[item.code] = buildInitialRowState(item);
      }
      setRows(initialRows);
      setResultState({
        loadedForOpen: true,
        error: null,
        meta: {
          legalName: result.legalName,
          statusText: result.statusText,
          fromPublicRegistry: result.fromPublicRegistry,
        },
        cnaes: result.cnaes,
      });
    });

    return () => {
      cancelled = true;
    };
  }, [open, issuerId]);

  const existingByCnae = new Set(profiles.map((p) => p.cnaeCode));
  const hasAnyDefaultProfile = profiles.some((p) => p.isDefault);

  const serviceCnaes = cnaes.filter(
    (item) => item.taxSuggestion.isService || promotedNonService[item.code],
  );
  const nonServiceCnaes = cnaes.filter(
    (item) => !item.taxSuggestion.isService && !promotedNonService[item.code],
  );

  const readyToBulkAdd = serviceCnaes.filter((item) => {
    const row = rows[item.code];
    if (!row || row.saved || existingByCnae.has(item.code)) return false;
    if (!row.nationalServiceCode) return false;
    if (requirePTotTribSn && parsePercent(row.pTotTribSn) === undefined) return false;
    return true;
  });

  function updateRow(code: string, patch: Partial<SuggestionRowState>) {
    setRows((prev) => ({
      ...prev,
      [code]: { ...(prev[code] as SuggestionRowState), ...patch },
    }));
  }

  function validateRow(row: SuggestionRowState): string | null {
    if (!row.nationalServiceCode) {
      return "Selecione o código de serviço (LC 116).";
    }
    const iss = Number(row.issRate.replace(",", "."));
    if (Number.isNaN(iss) || iss < 0 || iss > 100) {
      return "Informe uma alíquota de ISS válida.";
    }
    if (requirePTotTribSn && parsePercent(row.pTotTribSn) === undefined) {
      return "Informe a alíquota efetiva do Simples Nacional (%).";
    }
    return null;
  }

  async function saveSingle(cnae: PublicCnpjCnae, makeDefault: boolean): Promise<boolean> {
    const row = rows[cnae.code];
    if (!row) return false;

    const validationError = validateRow(row);
    if (validationError) {
      updateRow(cnae.code, { error: validationError });
      return false;
    }

    setSavingCode(cnae.code);
    const result = await saveIssuerServiceProfileAction(
      issuerId,
      null,
      buildInputFromSuggestion(cnae, row, makeDefault),
    );
    setSavingCode(null);

    if (result.errors || result.message) {
      const msg =
        result.message ??
        Object.values(result.errors ?? {})
          .flat()
          .filter(Boolean)
          .join(", ");
      updateRow(cnae.code, { error: msg || "Não foi possível salvar a tributação." });
      return false;
    }

    updateRow(cnae.code, { error: null, saved: true, editingCode: false });
    setSavedAny(true);
    return true;
  }

  function handleSaveAllReady() {
    startBulkTransition(async () => {
      let assignedDefault = hasAnyDefaultProfile;
      for (const item of readyToBulkAdd) {
        const shouldBeDefault = !assignedDefault && (item.isPrimary || readyToBulkAdd[0]?.code === item.code);
        const ok = await saveSingle(item, shouldBeDefault);
        if (ok && shouldBeDefault) {
          assignedDefault = true;
        }
      }
      onSaved();
    });
  }

  function handleClose(nextOpen: boolean) {
    if (!nextOpen) {
      if (savedAny) {
        onSaved();
      }
      setSavedAny(false);
      setPromotedNonService({});
      setExpandedNonService(false);
      setResultState({ loadedForOpen: false, error: null, meta: null, cnaes: [] });
    }
    onOpenChange(nextOpen);
  }

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="flex max-h-[90vh] max-w-4xl flex-col gap-0 overflow-hidden p-0">
        <DialogHeader className="space-y-1.5 border-b px-6 py-4">
          <DialogTitle className="flex items-center gap-2 text-navy">
            <SparklesIcon className="size-4 text-primary" />
            Tributações sugeridas pelos CNAEs do CNPJ
          </DialogTitle>
          <DialogDescription>
            {meta
              ? `${meta.legalName}${meta.statusText ? ` · ${meta.statusText}` : ""}${
                  meta.fromPublicRegistry ? " · Dados da Receita Federal" : ""
                }`
              : "Consultando atividades econômicas da empresa…"}
          </DialogDescription>
        </DialogHeader>

        <div className="flex-1 space-y-4 overflow-y-auto px-6 py-4">
          {loading ? (
            <div className="flex items-center gap-2.5 py-8 text-sm text-muted-foreground">
              <Loader2Icon className="size-4 animate-spin text-primary" />
              Buscando CNAEs no cartão CNPJ e calculando o enquadramento fiscal…
            </div>
          ) : error ? (
            <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive">
              {error}
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-accent/60 px-4 py-3">
                <div className="flex items-start gap-2.5 text-sm text-foreground">
                  <InfoIcon className="mt-0.5 size-4 shrink-0 text-primary" />
                  <p>
                    Já identificamos seus serviços e preenchemos o código nacional (LC 116), NBS e
                    alíquotas iniciais.{" "}
                    {requirePTotTribSn
                      ? "Para ME/EPP no Simples Nacional, confira o % efetivo conforme seu último PGDAS-D."
                      : "Confira a alíquota de ISS do seu município antes de salvar."}
                  </p>
                </div>
                {readyToBulkAdd.length > 1 ? (
                  <Button
                    type="button"
                    size="sm"
                    disabled={bulkSaving || savingCode !== null}
                    onClick={handleSaveAllReady}
                  >
                    {bulkSaving ? (
                      <>
                        <Loader2Icon className="size-3.5 animate-spin" />
                        Salvando…
                      </>
                    ) : (
                      `Adicionar todos (${readyToBulkAdd.length})`
                    )}
                  </Button>
                ) : null}
              </div>

              {serviceCnaes.length === 0 ? (
                <p className="py-4 text-sm text-muted-foreground">
                  Nenhuma atividade de serviço identificada automaticamente nos CNAEs deste CNPJ.
                </p>
              ) : (
                <ul className="space-y-3">
                  {serviceCnaes.map((item) => {
                    const row = rows[item.code];
                    if (!row) return null;
                    const alreadyExists = existingByCnae.has(item.code) || row.saved;
                    const isSaving = savingCode === item.code;

                    return (
                      <li
                        key={item.code}
                        className={cn(
                          "rounded-lg border bg-card p-4 transition-colors",
                          alreadyExists && "border-success/30 bg-success-soft/40",
                        )}
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-sm font-semibold text-foreground">
                                {item.description}
                              </span>
                              <span className="rounded bg-secondary px-2 py-0.5 font-mono text-xs text-secondary-foreground">
                                CNAE {formatCnaeCode(item.code)}
                              </span>
                              {item.isPrimary ? (
                                <span className="rounded bg-accent px-2 py-0.5 text-xs font-medium text-accent-foreground">
                                  Principal
                                </span>
                              ) : null}
                              {alreadyExists ? (
                                <span className="inline-flex items-center gap-1 rounded-full bg-success-soft px-2 py-0.5 text-xs font-medium text-success">
                                  <CheckCircle2Icon className="size-3" />
                                  Configurada
                                </span>
                              ) : null}
                            </div>

                            {!row.editingCode && row.nationalServiceCode ? (
                              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                                <span>
                                  <strong className="font-medium text-foreground">LC 116:</strong>{" "}
                                  {row.nationalServiceLabel}
                                </span>
                                {row.nbsCode ? (
                                  <span>
                                    <strong className="font-medium text-foreground">NBS:</strong>{" "}
                                    {row.nbsCode}
                                  </span>
                                ) : null}
                                {item.taxSuggestion.simplesAnexoExplanation ? (
                                  <span className="text-primary">
                                    {item.taxSuggestion.simplesAnexoExplanation}
                                  </span>
                                ) : null}
                                {item.taxSuggestion.suggestedIbsCbsHint ? (
                                  <span className="text-primary">
                                    {item.taxSuggestion.suggestedIbsCbsHint}
                                  </span>
                                ) : null}
                                <button
                                  type="button"
                                  className="font-medium text-primary underline-offset-2 hover:underline"
                                  onClick={() => updateRow(item.code, { editingCode: true })}
                                >
                                  Alterar código
                                </button>
                              </div>
                            ) : null}
                          </div>
                        </div>

                        {row.editingCode ? (
                          <div className="mt-3">
                            <AsyncCombobox
                              label="Código de serviço (LC 116)"
                              placeholder="Busque pelo código ou descrição do serviço"
                              value={row.nationalServiceCode}
                              displayValue={row.nationalServiceLabel}
                              searchAction={searchNationalServiceCombobox}
                              onSelect={(option) =>
                                updateRow(item.code, {
                                  nationalServiceCode: option.value,
                                  nationalServiceLabel: option.description
                                    ? `${option.value} — ${option.description}`
                                    : option.value,
                                  editingCode: false,
                                  error: null,
                                })
                              }
                            />
                          </div>
                        ) : null}

                        <div className="mt-3 flex flex-wrap items-end gap-3">
                          <div className="w-36 space-y-1">
                            <Label htmlFor={`iss-${item.code}`} className="text-xs">
                              Alíquota ISS (%)
                            </Label>
                            <Input
                              id={`iss-${item.code}`}
                              type="number"
                              step="0.01"
                              min="0"
                              max="100"
                              value={row.issRate}
                              onChange={(e) =>
                                updateRow(item.code, { issRate: e.target.value, error: null })
                              }
                            />
                          </div>

                          {requirePTotTribSn ? (
                            <div className="w-44 space-y-1">
                              <Label htmlFor={`sn-${item.code}`} className="text-xs">
                                Alíquota Simples (%)
                              </Label>
                              <Input
                                id={`sn-${item.code}`}
                                type="number"
                                step="0.01"
                                min="0"
                                max="100"
                                value={row.pTotTribSn}
                                onChange={(e) =>
                                  updateRow(item.code, { pTotTribSn: e.target.value, error: null })
                                }
                              />
                            </div>
                          ) : null}

                          <div className="ml-auto">
                            <Button
                              type="button"
                              size="sm"
                              variant={alreadyExists ? "outline" : "default"}
                              disabled={isSaving || bulkSaving}
                              onClick={() =>
                                void saveSingle(item, !hasAnyDefaultProfile && item.isPrimary)
                              }
                            >
                              {isSaving
                                ? "Salvando…"
                                : alreadyExists
                                  ? "Adicionar novamente"
                                  : "Adicionar tributação"}
                            </Button>
                          </div>
                        </div>

                        {row.error ? (
                          <p className="mt-2 text-xs text-destructive">{row.error}</p>
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
              )}

              {nonServiceCnaes.length > 0 ? (
                <div className="rounded-lg border border-dashed bg-muted/40 px-4 py-3">
                  <button
                    type="button"
                    className="flex w-full items-center justify-between text-left text-xs font-medium text-muted-foreground hover:text-foreground"
                    onClick={() => setExpandedNonService((prev) => !prev)}
                  >
                    <span>
                      {nonServiceCnaes.length}{" "}
                      {nonServiceCnaes.length === 1
                        ? "atividade de comércio/alimentação ignorada (não emite NFS-e)"
                        : "atividades de comércio/alimentação ignoradas (não emitem NFS-e)"}
                    </span>
                    {expandedNonService ? (
                      <ChevronUpIcon className="size-4" />
                    ) : (
                      <ChevronDownIcon className="size-4" />
                    )}
                  </button>
                  {expandedNonService ? (
                    <ul className="mt-3 space-y-2 border-t pt-3">
                      {nonServiceCnaes.map((item) => (
                        <li
                          key={item.code}
                          className="flex flex-wrap items-center justify-between gap-2 text-xs"
                        >
                          <div>
                            <span className="font-medium text-foreground">
                              {formatCnaeCode(item.code)} — {item.description}
                            </span>
                            {item.taxSuggestion.nonServiceReason ? (
                              <p className="text-muted-foreground">
                                {item.taxSuggestion.nonServiceReason}
                              </p>
                            ) : null}
                          </div>
                          <Button
                            type="button"
                            size="xs"
                            variant="outline"
                            onClick={() =>
                              setPromotedNonService((prev) => ({ ...prev, [item.code]: true }))
                            }
                          >
                            Configurar mesmo assim
                          </Button>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </div>
              ) : null}
            </>
          )}
        </div>

        <DialogFooter className="border-t px-6 py-3">
          <Button type="button" variant="outline" onClick={() => handleClose(false)}>
            Concluir
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
