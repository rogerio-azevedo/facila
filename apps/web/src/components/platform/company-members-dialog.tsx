"use client";

import { useEffect, useState } from "react";
import {
  CheckIcon,
  CopyIcon,
  ShieldCheckIcon,
  Trash2Icon,
  UserIcon,
  UserPenIcon,
} from "lucide-react";

import { revokeCompanyInvitationAction } from "@/actions/company-invitations";
import { getCompanyMembersAndInvitationsAction } from "@/actions/company-members";
import { EditUserDialog } from "@/components/team/edit-user-dialog";
import { InviteModal } from "@/components/team/invite-modal";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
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
import type { CompanyInvitationRecord } from "@/server/dal/company-invitations";
import type { CompanyMemberWithUser } from "@/server/dal/company-members";

type CompanyMembersDialogProps = {
  company: {
    id: string;
    name: string;
  } | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onChanged?: () => void;
};

type LoadedMembersState = {
  key: string | null;
  members: CompanyMemberWithUser[];
  invitations: CompanyInvitationRecord[];
};

export function CompanyMembersDialog({
  company,
  open,
  onOpenChange,
  onChanged,
}: CompanyMembersDialogProps) {
  const [reloadTick, setReloadTick] = useState(0);
  const [loaded, setLoaded] = useState<LoadedMembersState>({
    key: null,
    members: [],
    invitations: [],
  });
  const [copiedToken, setCopiedToken] = useState<string | null>(null);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [editingUser, setEditingUser] = useState<{
    id: string;
    name: string | null;
    email: string;
  } | null>(null);
  const [isEditDialogOpen, setIsEditDialogOpen] = useState(false);

  const companyId = company?.id ?? null;
  const requestKey = open && companyId ? `${companyId}:${reloadTick}` : null;

  useEffect(() => {
    if (!requestKey || !companyId) return;

    let cancelled = false;

    getCompanyMembersAndInvitationsAction(companyId)
      .then((data) => {
        if (cancelled) return;
        setLoaded({
          key: requestKey,
          members: data.members,
          invitations: data.invitations,
        });
      })
      .catch(() => {
        if (!cancelled) {
          setLoaded({ key: requestKey, members: [], invitations: [] });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [requestKey, companyId]);

  const loading = Boolean(requestKey) && loaded.key !== requestKey;
  const members = loading ? [] : loaded.members;
  const invitations = loading ? [] : loaded.invitations;

  function triggerReload() {
    setReloadTick((tick) => tick + 1);
  }

  async function handleCopy(token: string) {
    const fullUrl = `${window.location.origin}/invite/${token}`;
    try {
      await navigator.clipboard.writeText(fullUrl);
      setCopiedToken(token);
      setTimeout(() => setCopiedToken(null), 2500);
    } catch {
      // Fallback
    }
  }

  async function handleRevokeInvite(invitationId: string) {
    setRevokingId(invitationId);
    try {
      const res = await revokeCompanyInvitationAction({ invitationId });
      if (res.success) {
        triggerReload();
        onChanged?.();
      }
    } finally {
      setRevokingId(null);
    }
  }

  if (!company) return null;

  const pendingInvites = invitations.filter(
    (inv) => !inv.acceptedAt && !inv.revokedAt && new Date() <= new Date(inv.expiresAt),
  );

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="sm:max-w-2xl max-h-[85vh] overflow-y-auto">
          <DialogHeader className="flex flex-row items-center justify-between space-y-0 pb-2 pr-6">
            <div>
              <DialogTitle>Usuários e Acessos</DialogTitle>
              <DialogDescription>{company.name}</DialogDescription>
            </div>
            <InviteModal
              companyId={company.id}
              companyName={company.name}
              triggerText="Novo convite"
              triggerSize="sm"
              onSuccess={() => {
                triggerReload();
                onChanged?.();
              }}
            />
          </DialogHeader>

          {loading ? (
            <div className="py-8 text-center text-sm text-muted-foreground">
              Carregando usuários...
            </div>
          ) : (
            <div className="space-y-6 pt-2">
              <div>
                <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-2">
                  Membros Ativos ({members.length})
                </h4>
                <div className="rounded-md border">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Usuário</TableHead>
                        <TableHead>Papel</TableHead>
                        <TableHead>Entrada</TableHead>
                        <TableHead className="text-right">Ações</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {members.length === 0 ? (
                        <TableRow>
                          <TableCell colSpan={4} className="text-center text-muted-foreground py-4">
                            Nenhum membro ativo cadastrado.
                          </TableCell>
                        </TableRow>
                      ) : (
                        members.map((member) => (
                          <TableRow key={member.id}>
                            <TableCell>
                              <div className="flex items-center gap-2.5">
                                <Avatar className="h-7 w-7">
                                  {member.userImage ? <AvatarImage src={member.userImage} /> : null}
                                  <AvatarFallback className="text-[10px] bg-muted">
                                    {(member.userName || member.userEmail).slice(0, 2).toUpperCase()}
                                  </AvatarFallback>
                                </Avatar>
                                <div>
                                  <p className="text-sm font-medium leading-none">
                                    {member.userName || "Sem nome"}
                                  </p>
                                  <p className="text-xs text-muted-foreground mt-0.5">
                                    {member.userEmail}
                                  </p>
                                </div>
                              </div>
                            </TableCell>
                            <TableCell>
                              {member.role === "admin" ? (
                                <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
                                  <ShieldCheckIcon className="h-3 w-3" />
                                  Admin
                                </span>
                              ) : member.role === "sales" ? (
                                <span className="inline-flex items-center gap-1 rounded-full bg-accent px-2 py-0.5 text-xs font-medium text-primary">
                                  Vendedor
                                </span>
                              ) : member.role === "technician" ? (
                                <span className="inline-flex items-center gap-1 rounded-full bg-sky/50 px-2 py-0.5 text-xs font-medium text-navy">
                                  Técnico
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
                                  <UserIcon className="h-3 w-3" />
                                  Membro
                                </span>
                              )}
                            </TableCell>
                            <TableCell className="text-xs text-muted-foreground">
                              {new Intl.DateTimeFormat("pt-BR", { dateStyle: "short" }).format(
                                new Date(member.createdAt),
                              )}
                            </TableCell>
                            <TableCell className="text-right">
                              <Button
                                variant="ghost"
                                size="sm"
                                className="h-7 px-2 text-xs gap-1 text-muted-foreground hover:text-foreground"
                                onClick={() => {
                                  setEditingUser({
                                    id: member.userId,
                                    name: member.userName,
                                    email: member.userEmail,
                                  });
                                  setIsEditDialogOpen(true);
                                }}
                              >
                                <UserPenIcon className="h-3.5 w-3.5" />
                                Editar / Senha
                              </Button>
                            </TableCell>
                          </TableRow>
                        ))
                      )}
                    </TableBody>
                  </Table>
                </div>
              </div>

              {pendingInvites.length > 0 ? (
                <div>
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-2">
                    Convites / Links de Primeiro Acesso Pendentes ({pendingInvites.length})
                  </h4>
                  <div className="rounded-md border">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>E-mail</TableHead>
                          <TableHead>Papel</TableHead>
                          <TableHead className="text-right">Ações</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {pendingInvites.map((inv) => (
                          <TableRow key={inv.id}>
                            <TableCell className="text-sm font-medium">{inv.email}</TableCell>
                            <TableCell className="text-xs text-muted-foreground">
                              {inv.role === "admin"
                                ? "Admin"
                                : inv.role === "sales"
                                  ? "Vendedor"
                                  : inv.role === "technician"
                                    ? "Técnico"
                                    : "Membro"}
                            </TableCell>
                            <TableCell className="text-right">
                              <div className="inline-flex items-center gap-1.5">
                                <Button
                                  variant="outline"
                                  size="sm"
                                  className="h-7 text-xs gap-1"
                                  onClick={() => handleCopy(inv.token)}
                                >
                                  {copiedToken === inv.token ? (
                                    <>
                                      <CheckIcon className="h-3.5 w-3.5 text-primary" />
                                      Copiado
                                    </>
                                  ) : (
                                    <>
                                      <CopyIcon className="h-3.5 w-3.5" />
                                      Copiar link
                                    </>
                                  )}
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="icon-xs"
                                  title="Revogar convite"
                                  aria-label="Revogar convite"
                                  disabled={revokingId === inv.id}
                                  onClick={() => handleRevokeInvite(inv.id)}
                                >
                                  <Trash2Icon className="size-3.5 text-destructive" />
                                </Button>
                              </div>
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                </div>
              ) : null}
            </div>
          )}
        </DialogContent>
      </Dialog>

      <EditUserDialog
        user={editingUser}
        open={isEditDialogOpen}
        onOpenChange={setIsEditDialogOpen}
        onSuccess={() => {
          triggerReload();
          onChanged?.();
        }}
      />
    </>
  );
}
