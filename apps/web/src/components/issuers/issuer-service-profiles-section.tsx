"use client";

import {
  Building2Icon,
  CopyIcon,
  PencilIcon,
  PlusIcon,
  SparklesIcon,
  StarIcon,
  Trash2Icon,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import {
  cloneIssuerServiceProfilesAction,
  consultarCadastroMunicipalAction,
  deleteIssuerServiceProfileAction,
  setDefaultIssuerServiceProfileAction,
} from "@/actions/issuer-service-profiles";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { CnpjTaxSetupDialog } from "@/components/issuers/cnpj-tax-setup-dialog";
import {
  IssuerServiceProfileDialog,
  type ProfileFormState,
} from "@/components/issuers/issuer-service-profile-dialog";
import { MunicipalCadastroActivitiesDialog } from "@/components/issuers/municipal-cadastro-activities-dialog";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatCnaeCode, formatCnaeLine, stripCnaeCodePrefix } from "@/lib/format-cnae";
import { CUIABA_IBGE } from "@/lib/nfse-issnet";
import type { MunicipalCadastroActivity } from "@/schemas/municipal-cadastro";
import type { IssuerServiceProfileListItem } from "@/server/dal/issuer-service-profiles";

type IssuerServiceProfilesSectionProps = {
  issuerId: string;
  codMunicipioIbge: string;
  opSimpNac: "1" | "2" | "3";
  profiles: IssuerServiceProfileListItem[];
  cloneSourceIssuers?: Array<{ id: string; label: string }>;
  showSimplesFields?: boolean;
  requirePTotTribSn?: boolean;
};

export function IssuerServiceProfilesSection({
  issuerId,
  codMunicipioIbge,
  opSimpNac,
  profiles,
  cloneSourceIssuers = [],
  showSimplesFields = false,
  requirePTotTribSn = false,
}: IssuerServiceProfilesSectionProps) {
  const router = useRouter();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [cnpjSetupOpen, setCnpjSetupOpen] = useState(false);
  const [editingProfile, setEditingProfile] = useState<IssuerServiceProfileListItem | null>(null);
  const [initialForm, setInitialForm] = useState<ProfileFormState | null>(null);
  const [cadastroOpen, setCadastroOpen] = useState(false);
  const [cadastroLoading, setCadastroLoading] = useState(false);
  const [cadastroError, setCadastroError] = useState<string | null>(null);
  const [cadastroActivities, setCadastroActivities] = useState<MunicipalCadastroActivity[]>([]);
  const [cadastroMeta, setCadastroMeta] = useState<{ xNome?: string; statusCadastro?: string }>(
    {},
  );
  const [profileToDelete, setProfileToDelete] = useState<IssuerServiceProfileListItem | null>(
    null,
  );
  const [pending, startTransition] = useTransition();
  const [deletePending, startDeleteTransition] = useTransition();
  const [cloneSourceId, setCloneSourceId] = useState<string>(cloneSourceIssuers[0]?.id ?? "");
  const [cloneMessage, setCloneMessage] = useState<{
    tone: "success" | "error";
    text: string;
  } | null>(null);
  const [cloning, startCloneTransition] = useTransition();

  const supportsCadastroLookup = codMunicipioIbge === CUIABA_IBGE;

  function openCreateDialog(form?: ProfileFormState) {
    setEditingProfile(null);
    setInitialForm(form ?? null);
    setDialogOpen(true);
  }

  function openEditDialog(profile: IssuerServiceProfileListItem) {
    setEditingProfile(profile);
    setInitialForm(null);
    setDialogOpen(true);
  }

  function handleDialogOpenChange(open: boolean) {
    setDialogOpen(open);
    if (!open) {
      setInitialForm(null);
    }
  }

  function openDeleteDialog(profile: IssuerServiceProfileListItem) {
    setProfileToDelete(profile);
  }

  function handleDeleteDialogOpenChange(open: boolean) {
    if (!open && !deletePending) {
      setProfileToDelete(null);
    }
  }

  function confirmDelete() {
    if (!profileToDelete) {
      return;
    }

    startDeleteTransition(async () => {
      await deleteIssuerServiceProfileAction(issuerId, profileToDelete.id);
      setProfileToDelete(null);
      router.refresh();
    });
  }

  function handleSetDefault(profileId: string) {
    startTransition(async () => {
      await setDefaultIssuerServiceProfileAction(issuerId, profileId);
      router.refresh();
    });
  }

  function handleCloneProfiles() {
    if (!cloneSourceId) return;
    setCloneMessage(null);
    startCloneTransition(async () => {
      const result = await cloneIssuerServiceProfilesAction(issuerId, cloneSourceId);
      setCloneMessage({
        tone: result.success ? "success" : "error",
        text: result.message ?? "Tributações copiadas.",
      });
      if (result.success) {
        router.refresh();
      }
    });
  }

  async function handleConsultarCadastro() {
    setCadastroOpen(true);
    setCadastroLoading(true);
    setCadastroError(null);
    setCadastroActivities([]);

    const result = await consultarCadastroMunicipalAction(issuerId);
    setCadastroLoading(false);

    if (!result.success) {
      setCadastroError(result.message);
      return;
    }

    setCadastroActivities(result.atividades);
    setCadastroMeta({
      xNome: result.xNome,
      statusCadastro: result.statusCadastro,
    });
  }

  return (
    <div className="space-y-4 rounded-lg border bg-card p-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <h3 className="text-base font-semibold text-navy">Serviços e tributações</h3>
          <p className="text-sm text-muted-foreground">
            Perfis fiscais usados para emitir suas NFS-e. Importe pelos CNAEs do CNPJ para calcular
            o enquadramento automaticamente.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" onClick={() => setCnpjSetupOpen(true)}>
            <SparklesIcon className="size-4" />
            Configurar pelos CNAEs do CNPJ
          </Button>
          <Button type="button" variant="outline" onClick={() => openCreateDialog()}>
            <PlusIcon className="size-4" />
            Adicionar manualmente
          </Button>
          {supportsCadastroLookup ? (
            <Button
              type="button"
              variant="outline"
              onClick={() => void handleConsultarCadastro()}
            >
              <Building2Icon className="size-4 text-primary" />
              Consultar Prefeitura (ISSNet)
            </Button>
          ) : null}
        </div>
      </div>

      {cloneSourceIssuers.length > 0 ? (
        <div className="flex flex-col gap-2 rounded-md border bg-muted/20 p-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-1 flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-muted-foreground">
              Copiar tributações de outro emissor:
            </span>
            <Select value={cloneSourceId} onValueChange={setCloneSourceId} disabled={cloning}>
              <SelectTrigger className="h-8 w-full text-xs sm:w-[260px]">
                <SelectValue placeholder="Selecione um emissor" />
              </SelectTrigger>
              <SelectContent>
                {cloneSourceIssuers.map((source) => (
                  <SelectItem key={source.id} value={source.id}>
                    {source.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={!cloneSourceId || cloning}
              onClick={handleCloneProfiles}
            >
              <CopyIcon className="mr-1.5 size-3.5" />
              {cloning ? "Copiando..." : "Copiar tributações"}
            </Button>
          </div>
          {cloneMessage ? (
            <p
              className={`text-xs ${
                cloneMessage.tone === "success"
                  ? "text-emerald-700 dark:text-emerald-400"
                  : "text-destructive"
              }`}
            >
              {cloneMessage.text}
            </p>
          ) : null}
        </div>
      ) : null}

      {profiles.length === 0 ? (
        <div className="flex flex-col items-start justify-between gap-3 rounded-lg border border-dashed bg-muted/30 p-4 sm:flex-row sm:items-center">
          <div className="space-y-0.5">
            <p className="text-sm font-medium text-foreground">Nenhuma tributação configurada</p>
            <p className="text-xs text-muted-foreground">
              Buscamos os CNAEs da sua empresa no cartão CNPJ e já deixamos o código LC 116, NBS e
              alíquotas prontos para você confirmar.
            </p>
          </div>
          <Button type="button" size="sm" variant="outline" onClick={() => setCnpjSetupOpen(true)}>
            <SparklesIcon className="size-3.5 text-primary" />
            Sugerir pelos CNAEs
          </Button>
        </div>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Serviço / CNAE</TableHead>
              <TableHead>Enquadramento</TableHead>
              <TableHead>Alíquotas</TableHead>
              <TableHead>Padrão</TableHead>
              <TableHead className="text-right">Ações</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {profiles.map((profile) => {
              const displayName = stripCnaeCodePrefix(
                profile.cnaeCode,
                profile.name || profile.cnaeDescription || profile.cnaeCode,
              );

              return (
                <TableRow key={profile.id}>
                  <TableCell className="max-w-md whitespace-normal">
                    <p className="font-medium text-foreground">{displayName}</p>
                    <p className="font-mono text-xs text-muted-foreground">
                      CNAE {formatCnaeCode(profile.cnaeCode)}
                    </p>
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-wrap gap-1.5">
                      <span className="rounded bg-accent px-2 py-0.5 text-xs font-medium text-accent-foreground">
                        LC 116 · {profile.nationalServiceCode}
                      </span>
                      {profile.nbsCode ? (
                        <span className="rounded bg-secondary px-2 py-0.5 text-xs text-secondary-foreground">
                          NBS · {profile.nbsCode}
                        </span>
                      ) : null}
                      {profile.municipalTaxCode ? (
                        <span className="rounded bg-muted px-2 py-0.5 text-xs text-muted-foreground">
                          Mun. · {profile.municipalTaxCode}
                        </span>
                      ) : null}
                      {profile.cClassTrib && profile.cClassTrib !== "000001" ? (
                        <span className="rounded bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
                          IBS/CBS · {profile.cClassTrib}
                        </span>
                      ) : null}
                    </div>
                  </TableCell>
                  <TableCell>
                    <div className="space-y-0.5 text-xs">
                      <p className="font-medium text-foreground">
                        ISS {Number(profile.issRate).toFixed(2)}%
                        {profile.issRetained ? " (retido)" : ""}
                      </p>
                      {profile.pTotTribSn != null ? (
                        <p className="text-muted-foreground">
                          Simples {Number(profile.pTotTribSn).toFixed(2)}%
                        </p>
                      ) : profile.pTotTribFed != null ? (
                        <p className="text-muted-foreground">
                          Fed. {Number(profile.pTotTribFed).toFixed(2)}%
                        </p>
                      ) : null}
                      {profile.irrfRetained || profile.csrfRetained || profile.inssRetained ? (
                        <div className="flex flex-wrap gap-1 pt-0.5">
                          {profile.irrfRetained ? (
                            <span className="rounded bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground">
                              IRRF {Number(profile.irrfRate ?? 1.5).toFixed(2)}%
                            </span>
                          ) : null}
                          {profile.csrfRetained ? (
                            <span className="rounded bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground">
                              CSRF
                            </span>
                          ) : null}
                          {profile.inssRetained ? (
                            <span className="rounded bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground">
                              INSS {Number(profile.inssRate ?? 11).toFixed(2)}%
                            </span>
                          ) : null}
                        </div>
                      ) : null}
                    </div>
                  </TableCell>
                  <TableCell>
                    {profile.isDefault ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-warning-soft px-2.5 py-0.5 text-xs font-medium text-warning">
                        <StarIcon className="size-3" />
                        Padrão
                      </span>
                    ) : (
                      <Button
                        type="button"
                        variant="link"
                        size="sm"
                        className="h-auto px-0"
                        disabled={pending}
                        onClick={() => handleSetDefault(profile.id)}
                      >
                        Tornar padrão
                      </Button>
                    )}
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-1">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        aria-label="Editar tributação"
                        onClick={() => openEditDialog(profile)}
                      >
                        <PencilIcon />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        aria-label="Excluir tributação"
                        disabled={pending || deletePending}
                        onClick={() => openDeleteDialog(profile)}
                      >
                        <Trash2Icon />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      )}

      <Dialog open={profileToDelete !== null} onOpenChange={handleDeleteDialogOpenChange}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Excluir tributação?</DialogTitle>
            <DialogDescription>
              {profileToDelete
                ? `A tributação "${formatCnaeLine(profileToDelete.cnaeCode, profileToDelete.cnaeDescription ?? profileToDelete.name)}" será removida permanentemente.`
                : "Esta tributação será removida permanentemente."}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={deletePending}
              onClick={() => setProfileToDelete(null)}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={deletePending}
              onClick={confirmDelete}
            >
              {deletePending ? "Excluindo…" : "Excluir"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <CnpjTaxSetupDialog
        open={cnpjSetupOpen}
        onOpenChange={setCnpjSetupOpen}
        issuerId={issuerId}
        opSimpNac={opSimpNac}
        profiles={profiles}
        onSaved={() => router.refresh()}
      />

      <MunicipalCadastroActivitiesDialog
        open={cadastroOpen}
        onOpenChange={setCadastroOpen}
        issuerId={issuerId}
        loading={cadastroLoading}
        error={cadastroError}
        activities={cadastroActivities}
        meta={cadastroMeta}
        profiles={profiles}
        requirePTotTribSn={requirePTotTribSn}
        refreshOnClose
        onCreated={() => router.refresh()}
      />

      <IssuerServiceProfileDialog
        issuerId={issuerId}
        profileId={editingProfile?.id ?? null}
        open={dialogOpen}
        onOpenChange={handleDialogOpenChange}
        profile={editingProfile}
        initialForm={initialForm}
        opSimpNac={opSimpNac}
        showSimplesFields={showSimplesFields}
        requirePTotTribSn={requirePTotTribSn}
        defaultIsDefault={!profiles.some((profile) => profile.isDefault)}
        onSaved={() => router.refresh()}
      />
    </div>
  );
}
