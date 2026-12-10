"use client";

import {
  BriefcaseBusinessIcon,
  PauseCircleIcon,
  PlayCircleIcon,
  ShieldCheckIcon,
  UserCogIcon,
  UserIcon,
  WrenchIcon,
} from "lucide-react";
import { useEffect, useState } from "react";

import {
  getCompanyMembersAndInvitationsAction,
  reactivateCompanyMemberAction,
  suspendCompanyMemberAction,
} from "@/actions/company-members";
import { AccessAuditCard } from "@/components/team/access-audit-card";
import { EditMemberAccessDialog } from "@/components/team/edit-member-access-dialog";
import { InviteModal } from "@/components/team/invite-modal";
import { PendingInvitesCard } from "@/components/team/pending-invites-card";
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
import { companyRoleLabels } from "@/schemas/company-members";
import type { CompanyAccessEventItem } from "@/server/dal/company-access-events";
import type { CompanyInvitationListItem } from "@/server/dal/company-invitations";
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
  invitations: CompanyInvitationListItem[];
  auditEvents: CompanyAccessEventItem[];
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
    auditEvents: [],
  });
  const [editingMember, setEditingMember] = useState<CompanyMemberWithUser | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyMemberId, setBusyMemberId] = useState<string | null>(null);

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
          auditEvents: data.auditEvents,
        });
      })
      .catch(() => {
        if (!cancelled) {
          setLoaded({ key: requestKey, members: [], invitations: [], auditEvents: [] });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [requestKey, companyId]);

  const loading = Boolean(requestKey) && loaded.key !== requestKey;
  const members = loading ? [] : loaded.members;
  const invitations = loading ? [] : loaded.invitations;
  const auditEvents = loading ? [] : loaded.auditEvents;

  function triggerReload() {
    setReloadTick((tick) => tick + 1);
  }

  async function handleToggleSuspend(member: CompanyMemberWithUser) {
    setActionError(null);
    setBusyMemberId(member.id);
    try {
      const res =
        member.status === "suspended"
          ? await reactivateCompanyMemberAction({ memberId: member.id })
          : await suspendCompanyMemberAction({ memberId: member.id });
      if (res.error) {
        setActionError(res.error);
      } else {
        triggerReload();
        onChanged?.();
      }
    } finally {
      setBusyMemberId(null);
    }
  }

  if (!company) return null;

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-3xl">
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

          {actionError ? (
            <div className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs font-medium text-destructive">
              {actionError}
            </div>
          ) : null}

          {loading ? (
            <div className="py-8 text-center text-sm text-muted-foreground">
              Carregando usuários...
            </div>
          ) : (
            <div className="space-y-6 pt-2">
              <div>
                <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Vínculos na Empresa ({members.length})
                </h4>
                <div className="rounded-md border">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Usuário</TableHead>
                        <TableHead>Perfil</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead className="text-right">Ações</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {members.length === 0 ? (
                        <TableRow>
                          <TableCell
                            colSpan={4}
                            className="py-4 text-center text-muted-foreground"
                          >
                            Nenhum membro cadastrado.
                          </TableCell>
                        </TableRow>
                      ) : (
                        members.map((member) => {
                          const isSuspended = member.status === "suspended";
                          return (
                            <TableRow
                              key={member.id}
                              className={isSuspended ? "opacity-75" : undefined}
                            >
                              <TableCell>
                                <div className="flex items-center gap-2.5">
                                  <Avatar className="h-7 w-7">
                                    {member.userImage ? (
                                      <AvatarImage src={member.userImage} />
                                    ) : null}
                                    <AvatarFallback className="bg-muted text-[10px]">
                                      {(member.userName || member.userEmail)
                                        .slice(0, 2)
                                        .toUpperCase()}
                                    </AvatarFallback>
                                  </Avatar>
                                  <div>
                                    <p className="text-sm font-medium leading-none">
                                      {member.userName || "Sem nome"}
                                    </p>
                                    <p className="mt-0.5 text-xs text-muted-foreground">
                                      {member.userEmail}
                                    </p>
                                  </div>
                                </div>
                              </TableCell>
                              <TableCell>
                                {member.role === "admin" ? (
                                  <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
                                    <ShieldCheckIcon className="h-3 w-3" />
                                    {companyRoleLabels.admin}
                                  </span>
                                ) : member.role === "sales" ? (
                                  <span className="inline-flex items-center gap-1 rounded-full bg-accent px-2 py-0.5 text-xs font-medium text-primary">
                                    <BriefcaseBusinessIcon className="h-3 w-3" />
                                    {companyRoleLabels.sales}
                                  </span>
                                ) : member.role === "technician" ? (
                                  <span className="inline-flex items-center gap-1 rounded-full bg-sky/50 px-2 py-0.5 text-xs font-medium text-navy">
                                    <WrenchIcon className="h-3 w-3" />
                                    {companyRoleLabels.technician}
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 rounded-full bg-warning-soft px-2 py-0.5 text-xs font-medium text-warning">
                                    <UserIcon className="h-3 w-3" />
                                    {companyRoleLabels.member}
                                  </span>
                                )}
                              </TableCell>
                              <TableCell>
                                {isSuspended ? (
                                  <span className="inline-flex rounded-full bg-destructive/10 px-2 py-0.5 text-xs font-medium text-destructive">
                                    Suspenso
                                  </span>
                                ) : (
                                  <span className="inline-flex rounded-full bg-success-soft px-2 py-0.5 text-xs font-medium text-success">
                                    Ativo
                                  </span>
                                )}
                              </TableCell>
                              <TableCell className="text-right">
                                <div className="inline-flex items-center gap-1">
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    className="h-7 gap-1 px-2 text-xs text-muted-foreground hover:text-foreground"
                                    onClick={() => setEditingMember(member)}
                                  >
                                    <UserCogIcon className="h-3.5 w-3.5" />
                                    Acesso
                                  </Button>
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    className="h-7 gap-1 px-2 text-xs"
                                    disabled={busyMemberId === member.id}
                                    onClick={() => handleToggleSuspend(member)}
                                  >
                                    {isSuspended ? (
                                      <>
                                        <PlayCircleIcon className="h-3.5 w-3.5 text-success" />
                                        Reativar
                                      </>
                                    ) : (
                                      <>
                                        <PauseCircleIcon className="h-3.5 w-3.5 text-warning" />
                                        Suspender
                                      </>
                                    )}
                                  </Button>
                                </div>
                              </TableCell>
                            </TableRow>
                          );
                        })
                      )}
                    </TableBody>
                  </Table>
                </div>
              </div>

              <PendingInvitesCard
                invitations={invitations}
                onChanged={() => {
                  triggerReload();
                  onChanged?.();
                }}
              />

              <AccessAuditCard events={auditEvents} />
            </div>
          )}
        </DialogContent>
      </Dialog>

      <EditMemberAccessDialog
        member={editingMember}
        open={Boolean(editingMember)}
        onOpenChange={(isOpen) => {
          if (!isOpen) setEditingMember(null);
        }}
        onSuccess={() => {
          triggerReload();
          onChanged?.();
        }}
      />
    </>
  );
}
