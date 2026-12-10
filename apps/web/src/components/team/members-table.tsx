"use client";

import type { CompanyRole } from "@facila/shared";
import {
  BriefcaseBusinessIcon,
  MoreHorizontalIcon,
  PauseCircleIcon,
  PlayCircleIcon,
  ShieldCheckIcon,
  UserCogIcon,
  UserIcon,
  UserMinusIcon,
  WrenchIcon,
} from "lucide-react";
import { useState } from "react";

import {
  reactivateCompanyMemberAction,
  removeCompanyMemberAction,
  suspendCompanyMemberAction,
  updateCompanyMemberRoleAction,
} from "@/actions/company-members";
import { EditMemberAccessDialog } from "@/components/team/edit-member-access-dialog";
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
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatCurrency } from "@/lib/format-currency";
import { companyRoleLabels } from "@/schemas/company-members";
import type { CompanyMemberWithUser } from "@/server/dal/company-members";

type MembersTableProps = {
  members: CompanyMemberWithUser[];
  currentUserId: string;
  canManage: boolean;
  onChanged?: () => void;
};

export function MembersTable({
  members,
  currentUserId,
  canManage,
  onChanged,
}: MembersTableProps) {
  const [loadingMemberId, setLoadingMemberId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [editingMember, setEditingMember] = useState<CompanyMemberWithUser | null>(null);
  const [suspendingMember, setSuspendingMember] = useState<CompanyMemberWithUser | null>(null);
  const [suspendReason, setSuspendReason] = useState("");

  async function handleRoleChange(memberId: string, newRole: CompanyRole) {
    setActionError(null);
    setLoadingMemberId(memberId);
    try {
      const result = await updateCompanyMemberRoleAction({
        memberId,
        role: newRole,
      });
      if (result.error) {
        setActionError(result.error);
      } else {
        onChanged?.();
      }
    } catch {
      setActionError("Erro ao alterar o perfil do usuário.");
    } finally {
      setLoadingMemberId(null);
    }
  }

  async function handleConfirmSuspend(e: React.FormEvent) {
    e.preventDefault();
    if (!suspendingMember) return;
    setActionError(null);
    setLoadingMemberId(suspendingMember.id);
    try {
      const result = await suspendCompanyMemberAction({
        memberId: suspendingMember.id,
        reason: suspendReason.trim() || null,
      });
      if (result.error) {
        setActionError(result.error);
      } else {
        setSuspendingMember(null);
        setSuspendReason("");
        onChanged?.();
      }
    } catch {
      setActionError("Erro ao suspender acesso.");
    } finally {
      setLoadingMemberId(null);
    }
  }

  async function handleReactivate(memberId: string) {
    setActionError(null);
    setLoadingMemberId(memberId);
    try {
      const result = await reactivateCompanyMemberAction({ memberId });
      if (result.error) {
        setActionError(result.error);
      } else {
        onChanged?.();
      }
    } catch {
      setActionError("Erro ao reativar acesso.");
    } finally {
      setLoadingMemberId(null);
    }
  }

  async function handleRemoveMember(memberId: string, memberName: string) {
    if (
      !confirm(
        `Tem certeza que deseja remover o vínculo de ${memberName} desta empresa? Para preservar configurações operacionais, prefira Suspender acesso.`,
      )
    ) {
      return;
    }
    setActionError(null);
    setLoadingMemberId(memberId);
    try {
      const result = await removeCompanyMemberAction({ memberId });
      if (result.error) {
        setActionError(result.error);
      } else {
        onChanged?.();
      }
    } catch {
      setActionError("Erro ao remover o vínculo.");
    } finally {
      setLoadingMemberId(null);
    }
  }

  return (
    <div className="space-y-3">
      {actionError ? (
        <div className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm font-medium text-destructive">
          {actionError}
        </div>
      ) : null}

      <div className="rounded-md border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Usuário</TableHead>
              <TableHead>Perfil</TableHead>
              <TableHead>Status</TableHead>
              {canManage ? <TableHead>Custo/hora</TableHead> : null}
              <TableHead>Membro desde</TableHead>
              {canManage ? <TableHead className="w-[80px] text-right">Ações</TableHead> : null}
            </TableRow>
          </TableHeader>
          <TableBody>
            {members.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={canManage ? 6 : 4}
                  className="py-8 text-center text-sm text-muted-foreground"
                >
                  Nenhum membro encontrado para os filtros aplicados.
                </TableCell>
              </TableRow>
            ) : (
              members.map((member) => {
                const isSelf = member.userId === currentUserId;
                const isSuspended = member.status === "suspended";
                const initials = (member.userName || member.userEmail).slice(0, 2).toUpperCase();

                return (
                  <TableRow key={member.id} className={isSuspended ? "opacity-75" : undefined}>
                    <TableCell>
                      <div className="flex items-center gap-3">
                        <Avatar className="h-9 w-9">
                          {member.userImage ? <AvatarImage src={member.userImage} /> : null}
                          <AvatarFallback className="bg-muted text-xs font-semibold">
                            {initials}
                          </AvatarFallback>
                        </Avatar>
                        <div>
                          <p className="flex items-center gap-1.5 font-medium text-foreground">
                            {member.userName || "Sem nome"}
                            {isSelf ? (
                              <span className="rounded border px-1.5 py-0.5 text-[10px] text-muted-foreground">
                                você
                              </span>
                            ) : null}
                          </p>
                          <p className="text-xs text-muted-foreground">{member.userEmail}</p>
                          {member.phone ? (
                            <p className="text-[11px] text-muted-foreground">{member.phone}</p>
                          ) : null}
                        </div>
                      </div>
                    </TableCell>
                    <TableCell>
                      {member.role === "admin" ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-medium text-primary">
                          <ShieldCheckIcon className="h-3 w-3" />
                          {companyRoleLabels.admin}
                        </span>
                      ) : member.role === "sales" ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-accent px-2.5 py-0.5 text-xs font-medium text-primary">
                          <BriefcaseBusinessIcon className="h-3 w-3" />
                          {companyRoleLabels.sales}
                        </span>
                      ) : member.role === "technician" ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-sky/50 px-2.5 py-0.5 text-xs font-medium text-navy">
                          <WrenchIcon className="h-3 w-3" />
                          {companyRoleLabels.technician}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full bg-warning-soft px-2.5 py-0.5 text-xs font-medium text-warning">
                          <UserIcon className="h-3 w-3" />
                          {companyRoleLabels.member}
                        </span>
                      )}
                    </TableCell>
                    <TableCell>
                      {isSuspended ? (
                        <div>
                          <span className="inline-flex rounded-full bg-destructive/10 px-2 py-0.5 text-xs font-medium text-destructive">
                            Suspenso
                          </span>
                          {member.suspendedReason ? (
                            <p className="mt-0.5 max-w-[200px] truncate text-[11px] text-muted-foreground">
                              {member.suspendedReason}
                            </p>
                          ) : null}
                        </div>
                      ) : (
                        <span className="inline-flex rounded-full bg-success-soft px-2 py-0.5 text-xs font-medium text-success">
                          Ativo
                        </span>
                      )}
                    </TableCell>
                    {canManage ? (
                      <TableCell className="font-mono text-xs text-muted-foreground">
                        {member.hourlyCost ? formatCurrency(Number(member.hourlyCost)) : "—"}
                      </TableCell>
                    ) : null}
                    <TableCell className="text-sm text-muted-foreground">
                      {new Intl.DateTimeFormat("pt-BR", { dateStyle: "short" }).format(
                        new Date(member.createdAt),
                      )}
                    </TableCell>
                    {canManage ? (
                      <TableCell className="text-right">
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-8 w-8 p-0"
                              disabled={loadingMemberId === member.id}
                            >
                              <MoreHorizontalIcon className="h-4 w-4" />
                              <span className="sr-only">Ações</span>
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuItem onClick={() => setEditingMember(member)}>
                              <UserCogIcon className="mr-2 h-4 w-4" />
                              Gerenciar acesso / Perfil
                            </DropdownMenuItem>

                            <DropdownMenuSeparator />
                            <DropdownMenuLabel>Troca rápida de perfil</DropdownMenuLabel>
                            {member.role !== "admin" ? (
                              <DropdownMenuItem
                                onClick={() => handleRoleChange(member.id, "admin")}
                              >
                                <ShieldCheckIcon className="mr-2 h-4 w-4" />
                                Definir como Administrador
                              </DropdownMenuItem>
                            ) : null}
                            {member.role !== "sales" ? (
                              <DropdownMenuItem
                                onClick={() => handleRoleChange(member.id, "sales")}
                              >
                                <BriefcaseBusinessIcon className="mr-2 h-4 w-4" />
                                Definir como Vendedor (CRM)
                              </DropdownMenuItem>
                            ) : null}
                            {member.role !== "technician" ? (
                              <DropdownMenuItem
                                onClick={() => handleRoleChange(member.id, "technician")}
                              >
                                <WrenchIcon className="mr-2 h-4 w-4" />
                                Definir como Técnico (Campo)
                              </DropdownMenuItem>
                            ) : null}
                            {member.role !== "member" ? (
                              <DropdownMenuItem
                                onClick={() => handleRoleChange(member.id, "member")}
                              >
                                <UserIcon className="mr-2 h-4 w-4" />
                                Definir como Membro (legado)
                              </DropdownMenuItem>
                            ) : null}

                            <DropdownMenuSeparator />
                            {isSuspended ? (
                              <DropdownMenuItem onClick={() => handleReactivate(member.id)}>
                                <PlayCircleIcon className="mr-2 h-4 w-4 text-success" />
                                Reativar acesso
                              </DropdownMenuItem>
                            ) : (
                              <DropdownMenuItem
                                className="text-warning focus:text-warning"
                                onClick={() => {
                                  setActionError(null);
                                  setSuspendReason("");
                                  setSuspendingMember(member);
                                }}
                              >
                                <PauseCircleIcon className="mr-2 h-4 w-4" />
                                Suspender acesso
                              </DropdownMenuItem>
                            )}
                            <DropdownMenuItem
                              className="text-destructive focus:text-destructive"
                              onClick={() =>
                                handleRemoveMember(member.id, member.userName || member.userEmail)
                              }
                            >
                              <UserMinusIcon className="mr-2 h-4 w-4" />
                              Remover vínculo
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </TableCell>
                    ) : null}
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </div>

      <EditMemberAccessDialog
        member={editingMember}
        open={Boolean(editingMember)}
        onOpenChange={(open) => {
          if (!open) setEditingMember(null);
        }}
        onSuccess={onChanged}
      />

      <Dialog
        open={Boolean(suspendingMember)}
        onOpenChange={(open) => {
          if (!open) setSuspendingMember(null);
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Suspender acesso nesta empresa</DialogTitle>
            <DialogDescription>
              <strong>{suspendingMember?.userName || suspendingMember?.userEmail}</strong> perderá o
              acesso Web e Mobile imediatamente nesta empresa. Todo o histórico de CRM e Ordens de
              Serviço será preservado e você poderá reativar quando quiser.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleConfirmSuspend} className="space-y-4 pt-2">
            <div className="space-y-1.5">
              <Label htmlFor="suspendReason">Motivo da suspensão (opcional)</Label>
              <Input
                id="suspendReason"
                value={suspendReason}
                onChange={(e) => setSuspendReason(e.target.value)}
                placeholder="Ex: Desligamento, férias ou afastamento temporário"
                maxLength={300}
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setSuspendingMember(null)}
                disabled={Boolean(loadingMemberId)}
              >
                Cancelar
              </Button>
              <Button type="submit" variant="destructive" disabled={Boolean(loadingMemberId)}>
                {loadingMemberId ? "Suspendendo..." : "Confirmar suspensão"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
