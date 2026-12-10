"use client";

import type { CompanyRole } from "@facila/shared";
import { AlertTriangleIcon, CheckIcon, CopyIcon, MailCheckIcon, UserPlusIcon } from "lucide-react";
import { useState } from "react";

import { createCompanyInvitationAction } from "@/actions/company-invitations";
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
import { companyRoleDescriptions, companyRoleLabels } from "@/schemas/company-members";

type InviteModalProps = {
  companyId?: string;
  companyName?: string;
  triggerText?: string;
  triggerVariant?: "default" | "outline" | "secondary";
  triggerSize?: "default" | "sm" | "lg";
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  showTrigger?: boolean;
  onSuccess?: () => void;
};

export function InviteModal({
  companyId,
  companyName,
  triggerText = "Convidar usuário",
  triggerVariant = "default",
  triggerSize = "default",
  open: controlledOpen,
  onOpenChange: controlledOnOpenChange,
  showTrigger = true,
  onSuccess,
}: InviteModalProps) {
  const [internalOpen, setInternalOpen] = useState(false);
  const open = controlledOpen ?? internalOpen;
  const setOpen = controlledOnOpenChange ?? setInternalOpen;
  const [email, setEmail] = useState("");
  /** Sem valor padrão automático — obriga escolha explícita do perfil para evitar Membro legado acidental. */
  const [role, setRole] = useState<CompanyRole | "">("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [generatedUrl, setGeneratedUrl] = useState<string | null>(null);
  const [emailSent, setEmailSent] = useState(false);
  const [copied, setCopied] = useState(false);

  function resetForm() {
    setEmail("");
    setRole("");
    setError(null);
    setGeneratedUrl(null);
    setEmailSent(false);
    setCopied(false);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (!role) {
      setError("Selecione explicitamente o perfil de acesso antes de gerar o convite.");
      return;
    }

    setPending(true);

    try {
      const result = await createCompanyInvitationAction({
        email,
        role,
        companyId,
      });

      if (result.error) {
        setError(result.error);
        setPending(false);
        return;
      }

      if (result.inviteUrl) {
        const fullUrl = `${window.location.origin}${result.inviteUrl}`;
        setGeneratedUrl(fullUrl);
        setEmailSent(Boolean(result.emailDelivery?.sent));
        onSuccess?.();
      }
    } catch {
      setError("Erro ao gerar link de convite. Tente novamente.");
    } finally {
      setPending(false);
    }
  }

  async function handleCopy() {
    if (!generatedUrl) return;
    try {
      await navigator.clipboard.writeText(generatedUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      // Fallback
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) resetForm();
      }}
    >
      {showTrigger ? (
        <DialogTrigger asChild>
          <Button variant={triggerVariant} size={triggerSize} className="gap-2">
            <UserPlusIcon className="h-4 w-4" />
            {triggerText}
          </Button>
        </DialogTrigger>
      ) : null}
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Convidar para a empresa</DialogTitle>
          <DialogDescription>
            {companyName
              ? `Escolha o perfil e gere um convite de uso único para ${companyName}.`
              : "Escolha explicitamente o perfil de acesso. O link será exibido uma única vez após a criação."}
          </DialogDescription>
        </DialogHeader>

        {!generatedUrl ? (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="inviteEmail">E-mail do usuário</Label>
              <Input
                id="inviteEmail"
                type="email"
                placeholder="usuario@empresa.com.br"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                autoFocus
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="inviteRole">Perfil de acesso (obrigatório)</Label>
              <Select
                value={role}
                onValueChange={(val) => setRole(val as CompanyRole)}
              >
                <SelectTrigger id="inviteRole" className="w-full">
                  <SelectValue placeholder="Selecione o perfil de acesso..." />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="sales">Vendedor (CRM, propostas e carteira própria)</SelectItem>
                  <SelectItem value="technician">Técnico (Operação em campo / mobile)</SelectItem>
                  <SelectItem value="admin">Administrador (Gestão total da empresa)</SelectItem>
                  <SelectItem value="member">Membro (legado — backoffice amplo)</SelectItem>
                </SelectContent>
              </Select>

              {role ? (
                <p className="rounded-md bg-muted/50 px-3 py-2 text-xs text-muted-foreground">
                  {companyRoleDescriptions[role]}
                </p>
              ) : null}

              {role === "member" ? (
                <div className="flex items-start gap-2 rounded-md border border-warning/40 bg-warning-soft px-3 py-2 text-xs text-warning">
                  <AlertTriangleIcon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                  <span>
                    <strong>Atenção:</strong> o perfil <strong>Membro (legado)</strong> concede acesso
                    amplo a financeiro, fiscal, contratos, estoque e equipe do CRM. Prefira{" "}
                    <strong>Vendedor</strong> ou <strong>Técnico</strong> para acessos restritos.
                  </span>
                </div>
              ) : null}
            </div>

            {error ? <p className="text-sm font-medium text-destructive">{error}</p> : null}

            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setOpen(false)}
                disabled={pending}
              >
                Cancelar
              </Button>
              <Button type="submit" disabled={pending || !role}>
                {pending ? "Gerando convite..." : "Criar convite"}
              </Button>
            </div>
          </form>
        ) : (
          <div className="space-y-4 pt-2">
            <div className="space-y-1 rounded-lg border bg-muted/40 p-3 text-sm">
              <p className="font-medium text-foreground">Convite pronto!</p>
              <p className="text-xs text-muted-foreground">
                Convite emitido para <strong>{email}</strong> como{" "}
                <strong>{role ? companyRoleLabels[role] : ""}</strong> (válido por 7 dias).
              </p>
              {emailSent ? (
                <p className="flex items-center gap-1.5 pt-1 text-xs font-medium text-success">
                  <MailCheckIcon className="h-3.5 w-3.5" aria-hidden="true" />
                  E-mail de convite enviado automaticamente para o destinatário.
                </p>
              ) : null}
            </div>

            <div className="flex items-center gap-2">
              <Input
                value={generatedUrl}
                readOnly
                className="select-all bg-background font-mono text-xs"
              />
              <Button
                type="button"
                variant={copied ? "default" : "secondary"}
                className="shrink-0 gap-1.5"
                onClick={handleCopy}
              >
                {copied ? (
                  <>
                    <CheckIcon className="h-4 w-4 text-primary-foreground" />
                    Copiado!
                  </>
                ) : (
                  <>
                    <CopyIcon className="h-4 w-4" />
                    Copiar
                  </>
                )}
              </Button>
            </div>

            <p className="text-xs text-muted-foreground">
              Por segurança, este link é exibido <strong>apenas agora</strong> e não fica visível na
              listagem. Se precisar enviar novamente depois, use o botão <strong>Reenviar</strong>{" "}
              para gerar um novo link.
            </p>

            <div className="flex justify-end pt-2">
              <Button type="button" onClick={() => setOpen(false)}>
                Concluir
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
