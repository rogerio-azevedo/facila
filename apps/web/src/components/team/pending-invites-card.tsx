"use client";

import type { CompanyRole } from "@facila/shared";
import {
  CheckIcon,
  CopyIcon,
  MailCheckIcon,
  MailIcon,
  RefreshCwIcon,
  Trash2Icon,
} from "lucide-react";
import { useState } from "react";

import {
  resendCompanyInvitationAction,
  revokeCompanyInvitationAction,
} from "@/actions/company-invitations";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { companyRoleLabels } from "@/schemas/company-members";
import type {
  CompanyInvitationDerivedStatus,
  CompanyInvitationListItem,
} from "@/server/dal/company-invitations";

type PendingInvitesCardProps = {
  invitations: CompanyInvitationListItem[];
  onChanged?: () => void;
};

const statusLabels: Record<CompanyInvitationDerivedStatus, string> = {
  pending: "Pendente",
  accepted: "Aceito",
  revoked: "Revogado",
  expired: "Expirado",
};

const statusBadgeClasses: Record<CompanyInvitationDerivedStatus, string> = {
  pending: "bg-accent text-primary",
  accepted: "bg-success-soft text-success",
  revoked: "bg-muted text-muted-foreground",
  expired: "bg-warning-soft text-warning",
};

export function PendingInvitesCard({ invitations, onChanged }: PendingInvitesCardProps) {
  const [statusFilter, setStatusFilter] = useState<CompanyInvitationDerivedStatus | "all">(
    "pending",
  );
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const [resendingInvite, setResendingInvite] = useState<CompanyInvitationListItem | null>(null);
  const [resendRole, setResendRole] = useState<CompanyRole>("sales");
  const [resendPending, setResendPending] = useState(false);
  const [reissuedUrl, setReissuedUrl] = useState<string | null>(null);
  const [reissuedEmailSent, setReissuedEmailSent] = useState(false);
  const [copied, setCopied] = useState(false);

  const filtered = invitations.filter((inv) =>
    statusFilter === "all" ? true : inv.status === statusFilter,
  );
  const pendingCount = invitations.filter((i) => i.status === "pending").length;

  function openResendDialog(inv: CompanyInvitationListItem) {
    setActionError(null);
    setResendingInvite(inv);
    setResendRole(inv.role);
    setReissuedUrl(null);
    setReissuedEmailSent(false);
    setCopied(false);
  }

  async function handleConfirmResend() {
    if (!resendingInvite) return;
    setResendPending(true);
    setActionError(null);
    try {
      const res = await resendCompanyInvitationAction({
        invitationId: resendingInvite.id,
        role: resendRole,
      });
      if (res.error) {
        setActionError(res.error);
        setResendingInvite(null);
        return;
      }
      if (res.inviteUrl) {
        setReissuedUrl(`${window.location.origin}${res.inviteUrl}`);
        setReissuedEmailSent(Boolean(res.emailDelivery?.sent));
        onChanged?.();
      }
    } finally {
      setResendPending(false);
    }
  }

  async function handleRevoke(invitationId: string) {
    if (!confirm("Deseja realmente revogar este convite? O link anterior deixará de funcionar.")) {
      return;
    }
    setActionError(null);
    setRevokingId(invitationId);
    try {
      const res = await revokeCompanyInvitationAction({ invitationId });
      if (res.error) {
        setActionError(res.error);
      } else {
        onChanged?.();
      }
    } finally {
      setRevokingId(null);
    }
  }

  async function handleCopyReissued() {
    if (!reissuedUrl) return;
    try {
      await navigator.clipboard.writeText(reissuedUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      // Fallback
    }
  }

  return (
    <>
      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <MailIcon className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
              Convites da empresa ({pendingCount} pendente{pendingCount === 1 ? "" : "s"})
            </CardTitle>
            <CardDescription>
              Links de convite nunca são exibidos na listagem. Use Reenviar para emitir um novo link
              de uso único.
            </CardDescription>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {(["pending", "expired", "accepted", "revoked", "all"] as const).map((key) => (
              <Button
                key={key}
                type="button"
                size="sm"
                variant={statusFilter === key ? "default" : "outline"}
                className="h-7 px-2.5 text-xs"
                onClick={() => setStatusFilter(key)}
              >
                {key === "all" ? "Todos" : statusLabels[key]}
              </Button>
            ))}
          </div>
        </CardHeader>

        <CardContent className="space-y-3 p-0">
          {actionError ? (
            <div className="mx-6 rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs font-medium text-destructive">
              {actionError}
            </div>
          ) : null}

          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>E-mail</TableHead>
                <TableHead>Perfil</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Validade</TableHead>
                <TableHead className="text-right">Ações</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={5} className="py-6 text-center text-sm text-muted-foreground">
                    Nenhum convite encontrado para este filtro.
                  </TableCell>
                </TableRow>
              ) : (
                filtered.map((inv) => {
                  const isRevoking = revokingId === inv.id;
                  const canReissue = inv.status === "pending" || inv.status === "expired";
                  const canRevoke = inv.status === "pending";

                  return (
                    <TableRow key={inv.id}>
                      <TableCell>
                        <p className="font-medium text-foreground">{inv.email}</p>
                        {inv.invitedByName ? (
                          <p className="text-xs text-muted-foreground">
                            Por {inv.invitedByName}
                            {inv.resentCount > 0 ? ` · ${inv.resentCount} reenvio(s)` : ""}
                          </p>
                        ) : null}
                      </TableCell>
                      <TableCell>
                        <span className="inline-flex rounded-full bg-muted px-2 py-0.5 text-xs font-medium">
                          {companyRoleLabels[inv.role]}
                        </span>
                      </TableCell>
                      <TableCell>
                        <span
                          className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${statusBadgeClasses[inv.status]}`}
                        >
                          {statusLabels[inv.status]}
                        </span>
                      </TableCell>
                      <TableCell className="text-sm text-muted-foreground">
                        {new Intl.DateTimeFormat("pt-BR", {
                          dateStyle: "short",
                          timeStyle: "short",
                        }).format(new Date(inv.expiresAt))}
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          {canReissue ? (
                            <Button
                              variant="outline"
                              size="sm"
                              className="h-8 gap-1.5 text-xs"
                              onClick={() => openResendDialog(inv)}
                            >
                              <RefreshCwIcon className="h-3.5 w-3.5" aria-hidden="true" />
                              Reenviar
                            </Button>
                          ) : null}
                          {canRevoke ? (
                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-8 w-8 p-0 text-muted-foreground hover:text-destructive"
                              onClick={() => handleRevoke(inv.id)}
                              disabled={isRevoking}
                              title="Revogar convite"
                            >
                              <Trash2Icon className="h-4 w-4" aria-hidden="true" />
                              <span className="sr-only">Revogar convite</span>
                            </Button>
                          ) : null}
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Dialog
        open={Boolean(resendingInvite)}
        onOpenChange={(open) => {
          if (!open) {
            setResendingInvite(null);
            setReissuedUrl(null);
          }
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Reemitir link de convite</DialogTitle>
            <DialogDescription>
              {reissuedUrl
                ? "O link anterior foi invalidado. Copie o novo link agora — ele não será exibido novamente."
                : `Ao reenviar para ${resendingInvite?.email}, o link anterior será revogado imediatamente e uma nova validade de 7 dias será gerada.`}
            </DialogDescription>
          </DialogHeader>

          {!reissuedUrl ? (
            <div className="space-y-4 pt-2">
              <div className="space-y-2">
                <Label htmlFor="resendRole">Perfil de acesso do novo convite</Label>
                <Select
                  value={resendRole}
                  onValueChange={(val) => setResendRole(val as CompanyRole)}
                >
                  <SelectTrigger id="resendRole">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="sales">Vendedor</SelectItem>
                    <SelectItem value="technician">Técnico</SelectItem>
                    <SelectItem value="admin">Administrador</SelectItem>
                    <SelectItem value="member">Membro (legado)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setResendingInvite(null)}
                  disabled={resendPending}
                >
                  Cancelar
                </Button>
                <Button type="button" onClick={handleConfirmResend} disabled={resendPending}>
                  {resendPending ? "Emitindo..." : "Gerar novo link"}
                </Button>
              </div>
            </div>
          ) : (
            <div className="space-y-4 pt-2">
              {reissuedEmailSent ? (
                <p className="flex items-center gap-1.5 text-xs font-medium text-success">
                  <MailCheckIcon className="h-4 w-4" aria-hidden="true" />
                  Novo convite enviado por e-mail para {resendingInvite?.email}.
                </p>
              ) : null}
              <div className="flex items-center gap-2">
                <Input value={reissuedUrl} readOnly className="select-all font-mono text-xs" />
                <Button type="button" onClick={handleCopyReissued} className="shrink-0 gap-1.5">
                  {copied ? (
                    <>
                      <CheckIcon className="h-4 w-4" />
                      Copiado
                    </>
                  ) : (
                    <>
                      <CopyIcon className="h-4 w-4" />
                      Copiar
                    </>
                  )}
                </Button>
              </div>
              <div className="flex justify-end">
                <Button
                  type="button"
                  onClick={() => {
                    setResendingInvite(null);
                    setReissuedUrl(null);
                  }}
                >
                  Concluir
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
