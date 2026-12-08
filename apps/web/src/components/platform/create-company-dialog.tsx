"use client";

import { useMemo, useState, useTransition } from "react";
import {
  AlertTriangleIcon,
  Building2Icon,
  CheckIcon,
  CopyIcon,
  LinkIcon,
} from "lucide-react";

import { createCompanyAction } from "@/actions/companies";
import type { PlatformCompanyRow } from "@/components/platform/types";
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
import { findSimilarCompanies } from "@/lib/company-duplicates";
import { formatCnpj } from "@/lib/format-document";

type CreateCompanyDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  existingCompanies: readonly PlatformCompanyRow[];
  onCreated: (message: string) => void;
};

type CreateFormValues = {
  name: string;
  document: string;
  adminName: string;
  adminEmail: string;
  adminPassword: string;
};

const EMPTY_VALUES: CreateFormValues = {
  name: "",
  document: "",
  adminName: "",
  adminEmail: "",
  adminPassword: "",
};

export function CreateCompanyDialog({
  open,
  onOpenChange,
  existingCompanies,
  onCreated,
}: CreateCompanyDialogProps) {
  const [values, setValues] = useState<CreateFormValues>(EMPTY_VALUES);
  const [errors, setErrors] = useState<Record<string, string[] | undefined>>({});
  const [inviteUrl, setInviteUrl] = useState<string | null>(null);
  const [createdCompanyName, setCreatedCompanyName] = useState("");
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [isPending, startTransition] = useTransition();

  const similarCompanies = useMemo(
    () =>
      findSimilarCompanies(existingCompanies, {
        name: values.name,
        document: values.document,
      }),
    [existingCompanies, values.name, values.document],
  );

  const hasPassword = values.adminPassword.trim().length > 0;

  function resetDialog() {
    setValues(EMPTY_VALUES);
    setErrors({});
    setInviteUrl(null);
    setCreatedCompanyName("");
    setCopiedUrl(false);
  }

  function handleOpenChange(nextOpen: boolean) {
    onOpenChange(nextOpen);
    if (!nextOpen) {
      resetDialog();
    }
  }

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrors({});

    startTransition(async () => {
      try {
        const result = await createCompanyAction({
          name: values.name,
          document: values.document,
          adminName: values.adminName,
          adminEmail: values.adminEmail,
          adminPassword: values.adminPassword,
        });

        if (result.errors) {
          setErrors(result.errors);
          return;
        }

        if (result.inviteUrl) {
          setCreatedCompanyName(values.name.trim());
          setInviteUrl(result.inviteUrl);
          onCreated(`Empresa "${values.name.trim()}" criada com link de primeiro acesso.`);
          return;
        }

        const savedName = values.name.trim();
        handleOpenChange(false);
        onCreated(`Empresa "${savedName}" e administrador criados com sucesso.`);
      } catch {
        setErrors({ form: ["Não foi possível cadastrar a empresa. Tente novamente."] });
      }
    });
  }

  async function handleCopyInvite() {
    if (!inviteUrl) return;
    const full = `${window.location.origin}${inviteUrl}`;
    try {
      await navigator.clipboard.writeText(full);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 2500);
    } catch {
      // Fallback silencioso
    }
  }

  const fullInviteUrl =
    inviteUrl && typeof window !== "undefined" ? `${window.location.origin}${inviteUrl}` : inviteUrl ?? "";

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Building2Icon className="size-5 text-primary" aria-hidden="true" />
            Nova empresa
          </DialogTitle>
          <DialogDescription>
            Cadastre uma nova empresa cliente na plataforma e configure o primeiro acesso do administrador.
          </DialogDescription>
        </DialogHeader>

        {inviteUrl ? (
          <div className="space-y-4 pt-1">
            <div className="rounded-lg border border-primary/25 bg-accent/60 p-4 space-y-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-primary">
                <LinkIcon className="size-4" aria-hidden="true" />
                Empresa criada! Link de primeiro acesso pronto:
              </div>
              <p className="text-xs text-muted-foreground">
                A empresa <strong className="text-foreground">{createdCompanyName}</strong> foi criada
                com o plano de contas inicial. Envie o link abaixo para o administrador definir sua senha.
              </p>
              <div className="flex items-center gap-2 pt-1">
                <Input
                  value={fullInviteUrl}
                  readOnly
                  className="bg-background font-mono text-xs select-all"
                />
                <Button
                  type="button"
                  size="sm"
                  variant={copiedUrl ? "default" : "secondary"}
                  className="shrink-0 gap-1.5"
                  onClick={handleCopyInvite}
                >
                  {copiedUrl ? (
                    <>
                      <CheckIcon className="size-4" aria-hidden="true" />
                      Copiado
                    </>
                  ) : (
                    <>
                      <CopyIcon className="size-4" aria-hidden="true" />
                      Copiar link
                    </>
                  )}
                </Button>
              </div>
            </div>

            <DialogFooter>
              <Button type="button" onClick={() => handleOpenChange(false)}>
                Concluir
              </Button>
            </DialogFooter>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4 pt-1">
            {errors.form ? (
              <div className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
                {errors.form.join(", ")}
              </div>
            ) : null}

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="create-company-name">Nome da empresa *</Label>
                <Input
                  id="create-company-name"
                  value={values.name}
                  onChange={(e) => setValues((v) => ({ ...v, name: e.target.value }))}
                  placeholder="Ex: Escritório Alpha"
                  required
                  autoFocus
                />
                {errors.name ? (
                  <p className="text-xs text-destructive">{errors.name[0]}</p>
                ) : null}
              </div>

              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="create-company-document">
                  CNPJ{" "}
                  <span className="text-xs font-normal text-muted-foreground">(opcional)</span>
                </Label>
                <Input
                  id="create-company-document"
                  value={values.document}
                  onChange={(e) =>
                    setValues((v) => ({ ...v, document: formatCnpj(e.target.value) }))
                  }
                  placeholder="00.000.000/0000-00"
                  inputMode="numeric"
                />
                {errors.document ? (
                  <p className="text-xs text-destructive">{errors.document[0]}</p>
                ) : null}
              </div>

              {similarCompanies.length > 0 ? (
                <div className="sm:col-span-2 rounded-lg border border-warning/40 bg-warning-soft p-3 text-xs text-foreground">
                  <div className="flex items-start gap-2">
                    <AlertTriangleIcon
                      className="mt-0.5 size-4 shrink-0 text-warning"
                      aria-hidden="true"
                    />
                    <div className="space-y-1">
                      <p className="font-semibold text-warning">
                        Possível empresa duplicada detectada
                      </p>
                      <p className="text-muted-foreground">
                        Já existe cadastro semelhante:{" "}
                        {similarCompanies.map((item, idx) => (
                          <span key={item.id}>
                            {idx > 0 ? ", " : null}
                            <strong className="text-foreground">{item.name}</strong> (
                            <span className="font-mono">{item.slug}</span>)
                          </span>
                        ))}
                        . Confirme antes de criar outro registro.
                      </p>
                    </div>
                  </div>
                </div>
              ) : null}
            </div>

            <div className="border-t pt-4 space-y-4">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Administrador inicial
              </p>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="create-admin-email">E-mail do admin *</Label>
                  <Input
                    id="create-admin-email"
                    type="email"
                    value={values.adminEmail}
                    onChange={(e) => setValues((v) => ({ ...v, adminEmail: e.target.value }))}
                    placeholder="cliente@empresa.com.br"
                    required
                  />
                  {errors.adminEmail ? (
                    <p className="text-xs text-destructive">{errors.adminEmail[0]}</p>
                  ) : null}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="create-admin-name">
                    Nome do admin {hasPassword ? "*" : null}
                  </Label>
                  <Input
                    id="create-admin-name"
                    value={values.adminName}
                    onChange={(e) => setValues((v) => ({ ...v, adminName: e.target.value }))}
                    placeholder="Nome do responsável"
                    required={hasPassword}
                  />
                  {errors.adminName ? (
                    <p className="text-xs text-destructive">{errors.adminName[0]}</p>
                  ) : null}
                </div>

                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="create-admin-password">
                    Senha inicial{" "}
                    <span className="text-xs font-normal text-muted-foreground">
                      (opcional — deixe em branco para gerar link de 1º acesso)
                    </span>
                  </Label>
                  <Input
                    id="create-admin-password"
                    type="password"
                    value={values.adminPassword}
                    onChange={(e) => setValues((v) => ({ ...v, adminPassword: e.target.value }))}
                    placeholder="Defina uma senha ou deixe vazio"
                  />
                  {errors.adminPassword ? (
                    <p className="text-xs text-destructive">{errors.adminPassword[0]}</p>
                  ) : null}
                </div>
              </div>
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => handleOpenChange(false)}
                disabled={isPending}
              >
                Cancelar
              </Button>
              <Button type="submit" disabled={isPending}>
                {isPending ? "Criando..." : "Criar empresa"}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
