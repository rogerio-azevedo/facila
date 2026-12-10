"use client";

import type { CompanyRole } from "@facila/shared";
import {
  AlertTriangleIcon,
  KeyRoundIcon,
  MailCheckIcon,
  ShieldCheckIcon,
  UserCogIcon,
} from "lucide-react";
import { useState } from "react";

import {
  updateCompanyMemberOperationalAction,
  updateCompanyMemberRoleAction,
} from "@/actions/company-members";
import { requestMemberPasswordResetAction } from "@/actions/users";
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
import { companyRoleDescriptions, companyRoleLabels } from "@/schemas/company-members";
import type { CompanyMemberWithUser } from "@/server/dal/company-members";

type EditMemberAccessDialogProps = {
  member: CompanyMemberWithUser | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSuccess?: () => void;
};

function EditMemberAccessForm({
  member,
  onOpenChange,
  onSuccess,
}: {
  member: CompanyMemberWithUser;
  onOpenChange: (open: boolean) => void;
  onSuccess?: () => void;
}) {
  const [role, setRole] = useState<CompanyRole>(member.role);
  const [phone, setPhone] = useState(member.phone ?? "");
  const [hourlyCost, setHourlyCost] = useState(member.hourlyCost ?? "");
  const [isActiveFieldTech, setIsActiveFieldTech] = useState(member.isActiveFieldTech);
  const [pending, setPending] = useState(false);
  const [resetPending, setResetPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resetFeedback, setResetFeedback] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setPending(true);

    try {
      if (role !== member.role) {
        const roleRes = await updateCompanyMemberRoleAction({
          memberId: member.id,
          role,
        });
        if (roleRes.error) {
          setError(roleRes.error);
          return;
        }
      }

      const opRes = await updateCompanyMemberOperationalAction({
        memberId: member.id,
        phone: phone.trim() || null,
        hourlyCost: hourlyCost.trim() === "" ? null : Number(hourlyCost.replace(",", ".")),
        isActiveFieldTech,
      });

      if (opRes.error) {
        setError(opRes.error);
        return;
      }

      onOpenChange(false);
      onSuccess?.();
    } catch {
      setError("Erro ao atualizar acesso na empresa. Tente novamente.");
    } finally {
      setPending(false);
    }
  }

  async function handleDispatchPasswordReset() {
    setError(null);
    setResetFeedback(null);
    setResetPending(true);
    try {
      const res = await requestMemberPasswordResetAction({ memberId: member.id });
      if (res.error) {
        setError(res.error);
      } else {
        setResetFeedback(
          res.message ?? `Link de redefinição enviado para o e-mail de ${member.userEmail}.`,
        );
      }
    } catch {
      setError("Não foi possível disparar a recuperação de senha.");
    } finally {
      setResetPending(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4 pt-2">
      <div className="rounded-lg border bg-muted/40 p-3 text-xs">
        <p className="font-medium text-foreground">{member.userName || "Sem nome"}</p>
        <p className="text-muted-foreground">{member.userEmail}</p>
        <p className="mt-1 text-[11px] text-muted-foreground">
          Nome e senha pertencem à identidade global do titular e não podem ser editados por
          administradores de empresa.
        </p>
      </div>

      <div className="space-y-2">
        <Label htmlFor="memberRole">Perfil nesta empresa</Label>
        <Select value={role} onValueChange={(val) => setRole(val as CompanyRole)}>
          <SelectTrigger id="memberRole">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="admin">{companyRoleLabels.admin}</SelectItem>
            <SelectItem value="sales">{companyRoleLabels.sales}</SelectItem>
            <SelectItem value="technician">{companyRoleLabels.technician}</SelectItem>
            <SelectItem value="member">{companyRoleLabels.member}</SelectItem>
          </SelectContent>
        </Select>
        <p className="text-xs text-muted-foreground">{companyRoleDescriptions[role]}</p>
        {role === "member" ? (
          <div className="flex items-start gap-2 rounded-md border border-warning/40 bg-warning-soft px-3 py-2 text-xs text-warning">
            <AlertTriangleIcon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <span>Perfil legado com acesso amplo ao backoffice.</span>
          </div>
        ) : null}
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="memberPhone">Telefone operacional</Label>
          <Input
            id="memberPhone"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="(11) 99999-9999"
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="memberHourlyCost">Custo/hora técnico (R$)</Label>
          <Input
            id="memberHourlyCost"
            type="number"
            min="0"
            step="0.01"
            value={hourlyCost}
            onChange={(e) => setHourlyCost(e.target.value)}
            placeholder="0,00"
          />
        </div>
      </div>

      <label
        htmlFor="memberFieldTech"
        className="flex cursor-pointer items-center justify-between gap-3 rounded-md border px-3 py-2.5"
      >
        <div className="space-y-0.5">
          <span className="text-sm font-medium text-foreground">Atua como técnico em campo</span>
          <p className="text-xs text-muted-foreground">
            Permite atribuir Ordens de Serviço e viatura para este membro.
          </p>
        </div>
        <input
          id="memberFieldTech"
          type="checkbox"
          checked={isActiveFieldTech}
          onChange={(e) => setIsActiveFieldTech(e.target.checked)}
          className="size-4 accent-primary"
        />
      </label>

      <div className="space-y-2 border-t pt-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              <KeyRoundIcon className="h-3.5 w-3.5" aria-hidden="true" />
              Credenciais do titular
            </p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Envie um link seguro de redefinição diretamente para o e-mail verificado do usuário.
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleDispatchPasswordReset}
            disabled={resetPending || pending}
          >
            {resetPending ? "Enviando..." : "Enviar redefinição"}
          </Button>
        </div>
        {resetFeedback ? (
          <p className="flex items-center gap-1.5 text-xs font-medium text-success">
            <MailCheckIcon className="h-3.5 w-3.5" aria-hidden="true" />
            {resetFeedback}
          </p>
        ) : null}
      </div>

      {error ? <p className="text-sm font-medium text-destructive">{error}</p> : null}

      <div className="flex justify-end gap-2 pt-2">
        <Button
          type="button"
          variant="outline"
          onClick={() => onOpenChange(false)}
          disabled={pending}
        >
          Cancelar
        </Button>
        <Button type="submit" disabled={pending} className="gap-1.5">
          <ShieldCheckIcon className="h-4 w-4" aria-hidden="true" />
          {pending ? "Salvando..." : "Salvar acesso"}
        </Button>
      </div>
    </form>
  );
}

export function EditMemberAccessDialog({
  member,
  open,
  onOpenChange,
  onSuccess,
}: EditMemberAccessDialogProps) {
  if (!member) return null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <UserCogIcon className="h-5 w-5 text-primary" aria-hidden="true" />
            Gerenciar acesso na empresa
          </DialogTitle>
          <DialogDescription>
            Ajuste o perfil e os dados operacionais deste vínculo sem alterar a identidade global do
            usuário.
          </DialogDescription>
        </DialogHeader>

        <EditMemberAccessForm
          key={`${member.id}-${open ? "open" : "closed"}`}
          member={member}
          onOpenChange={onOpenChange}
          onSuccess={onSuccess}
        />
      </DialogContent>
    </Dialog>
  );
}
