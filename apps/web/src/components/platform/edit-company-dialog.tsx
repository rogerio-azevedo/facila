"use client";

import { useMemo, useState, useTransition } from "react";
import { AlertTriangleIcon, PencilIcon, WandSparklesIcon } from "lucide-react";

import { updateCompanyByPlatformAction } from "@/actions/companies";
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
import { formatCnpj, formatPhone } from "@/lib/format-document";
import { slugify } from "@/lib/slugify";

type EditCompanyDialogProps = {
  company: PlatformCompanyRow | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  existingCompanies: readonly PlatformCompanyRow[];
  onUpdated: (message: string) => void;
};

type EditFormValues = {
  name: string;
  slug: string;
  legalName: string;
  document: string;
  email: string;
  phone: string;
  logoUrl: string;
};

function buildInitialValues(company: PlatformCompanyRow): EditFormValues {
  return {
    name: company.name,
    slug: company.slug,
    legalName: company.legalName ?? "",
    document: company.document ? formatCnpj(company.document) : "",
    email: company.email ?? "",
    phone: company.phone ? formatPhone(company.phone) : "",
    logoUrl: company.logoUrl ?? "",
  };
}

type EditCompanyFormProps = {
  company: PlatformCompanyRow;
  existingCompanies: readonly PlatformCompanyRow[];
  onCancel: () => void;
  onUpdated: (message: string) => void;
};

function EditCompanyForm({
  company,
  existingCompanies,
  onCancel,
  onUpdated,
}: EditCompanyFormProps) {
  const [values, setValues] = useState<EditFormValues>(() => buildInitialValues(company));
  const [errors, setErrors] = useState<Record<string, string[] | undefined>>({});
  const [isPending, startTransition] = useTransition();

  const similarCompanies = useMemo(
    () =>
      findSimilarCompanies(existingCompanies, {
        name: values.name,
        document: values.document,
        excludeId: company.id,
      }),
    [company.id, existingCompanies, values.name, values.document],
  );

  function handleGenerateSlugFromName() {
    const generated = slugify(values.name);
    if (generated) {
      setValues((v) => ({ ...v, slug: generated }));
    }
  }

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrors({});

    startTransition(async () => {
      try {
        const result = await updateCompanyByPlatformAction(company.id, values);

        if (result.errors) {
          setErrors(result.errors);
          return;
        }

        const savedName = values.name.trim();
        onUpdated(`Empresa "${savedName}" atualizada com sucesso.`);
      } catch {
        setErrors({ form: ["Não foi possível salvar as alterações. Tente novamente."] });
      }
    });
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4 pt-1">
      {errors.form ? (
        <div className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {errors.form.join(", ")}
        </div>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="edit-company-name">Nome de exibição *</Label>
          <Input
            id="edit-company-name"
            value={values.name}
            onChange={(e) => setValues((v) => ({ ...v, name: e.target.value }))}
            placeholder="Nome fantasia"
            required
          />
          {errors.name ? <p className="text-xs text-destructive">{errors.name[0]}</p> : null}
        </div>

        <div className="space-y-1.5 sm:col-span-2">
          <div className="flex items-center justify-between gap-2">
            <Label htmlFor="edit-company-slug">Slug (identificador único) *</Label>
            <Button
              type="button"
              variant="ghost"
              size="xs"
              className="h-6 text-xs text-primary"
              onClick={handleGenerateSlugFromName}
            >
              <WandSparklesIcon className="size-3" aria-hidden="true" />
              Gerar do nome
            </Button>
          </div>
          <Input
            id="edit-company-slug"
            value={values.slug}
            onChange={(e) =>
              setValues((v) => ({
                ...v,
                slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ""),
              }))
            }
            placeholder="ex: minha-empresa"
            className="font-mono text-sm"
            required
          />
          {errors.slug ? (
            <p className="text-xs text-destructive">{errors.slug[0]}</p>
          ) : (
            <p className="text-xs text-muted-foreground">
              Apenas letras minúsculas, números e hífens.
            </p>
          )}
        </div>

        {similarCompanies.length > 0 ? (
          <div className="sm:col-span-2 rounded-lg border border-warning/40 bg-warning-soft p-3 text-xs text-foreground">
            <div className="flex items-start gap-2">
              <AlertTriangleIcon
                className="mt-0.5 size-4 shrink-0 text-warning"
                aria-hidden="true"
              />
              <div className="space-y-0.5">
                <p className="font-semibold text-warning">
                  Existe outra empresa com dados semelhantes
                </p>
                <p className="text-muted-foreground">
                  {similarCompanies.map((item, idx) => (
                    <span key={item.id}>
                      {idx > 0 ? ", " : null}
                      <strong className="text-foreground">{item.name}</strong> (
                      <span className="font-mono">{item.slug}</span>)
                    </span>
                  ))}
                </p>
              </div>
            </div>
          </div>
        ) : null}

        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="edit-company-legal-name">Razão social</Label>
          <Input
            id="edit-company-legal-name"
            value={values.legalName}
            onChange={(e) => setValues((v) => ({ ...v, legalName: e.target.value }))}
            placeholder="Razão social completa"
          />
          {errors.legalName ? (
            <p className="text-xs text-destructive">{errors.legalName[0]}</p>
          ) : null}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="edit-company-document">CNPJ</Label>
          <Input
            id="edit-company-document"
            value={values.document}
            onChange={(e) => setValues((v) => ({ ...v, document: formatCnpj(e.target.value) }))}
            placeholder="00.000.000/0000-00"
            inputMode="numeric"
          />
          {errors.document ? (
            <p className="text-xs text-destructive">{errors.document[0]}</p>
          ) : null}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="edit-company-phone">Telefone</Label>
          <Input
            id="edit-company-phone"
            value={values.phone}
            onChange={(e) => setValues((v) => ({ ...v, phone: formatPhone(e.target.value) }))}
            placeholder="(00) 00000-0000"
            inputMode="tel"
          />
          {errors.phone ? <p className="text-xs text-destructive">{errors.phone[0]}</p> : null}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="edit-company-email">E-mail de contato</Label>
          <Input
            id="edit-company-email"
            type="email"
            value={values.email}
            onChange={(e) => setValues((v) => ({ ...v, email: e.target.value }))}
            placeholder="contato@empresa.com.br"
          />
          {errors.email ? <p className="text-xs text-destructive">{errors.email[0]}</p> : null}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="edit-company-logo">URL do logotipo</Label>
          <Input
            id="edit-company-logo"
            type="url"
            value={values.logoUrl}
            onChange={(e) => setValues((v) => ({ ...v, logoUrl: e.target.value }))}
            placeholder="https://..."
          />
          {errors.logoUrl ? (
            <p className="text-xs text-destructive">{errors.logoUrl[0]}</p>
          ) : null}
        </div>
      </div>

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onCancel} disabled={isPending}>
          Cancelar
        </Button>
        <Button type="submit" disabled={isPending}>
          {isPending ? "Salvando..." : "Salvar alterações"}
        </Button>
      </DialogFooter>
    </form>
  );
}

export function EditCompanyDialog({
  company,
  open,
  onOpenChange,
  existingCompanies,
  onUpdated,
}: EditCompanyDialogProps) {
  if (!company) return null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <PencilIcon className="size-4 text-primary" aria-hidden="true" />
            Editar empresa
          </DialogTitle>
          <DialogDescription>
            Atualize os dados cadastrais e o slug identificador da empresa.
          </DialogDescription>
        </DialogHeader>

        <EditCompanyForm
          key={company.id}
          company={company}
          existingCompanies={existingCompanies}
          onCancel={() => onOpenChange(false)}
          onUpdated={(message) => {
            onOpenChange(false);
            onUpdated(message);
          }}
        />
      </DialogContent>
    </Dialog>
  );
}
