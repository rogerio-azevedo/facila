"use client";

import type { CompanyRole } from "@facila/shared";
import { AlertTriangleIcon, SearchIcon } from "lucide-react";
import { useMemo, useState } from "react";

import { AccessAuditCard } from "@/components/team/access-audit-card";
import { MembersTable } from "@/components/team/members-table";
import { PendingInvitesCard } from "@/components/team/pending-invites-card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { companyRoleLabels } from "@/schemas/company-members";
import type { CompanyAccessEventItem } from "@/server/dal/company-access-events";
import type { CompanyInvitationListItem } from "@/server/dal/company-invitations";
import type { CompanyMemberWithUser } from "@/server/dal/company-members";

type UsersWorkspaceProps = {
  members: CompanyMemberWithUser[];
  invitations: CompanyInvitationListItem[];
  auditEvents: CompanyAccessEventItem[];
  currentUserId: string;
  canManageMembers: boolean;
  canManageInvitations: boolean;
};

type ActiveTab = "members" | "invitations" | "audit";

export function UsersWorkspace({
  members,
  invitations,
  auditEvents,
  currentUserId,
  canManageMembers,
  canManageInvitations,
}: UsersWorkspaceProps) {
  const [activeTab, setActiveTab] = useState<ActiveTab>("members");
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState<CompanyRole | "all">("all");
  const [statusFilter, setStatusFilter] = useState<"active" | "suspended" | "all">("active");

  const activeCount = useMemo(
    () => members.filter((m) => m.status === "active").length,
    [members],
  );
  const suspendedCount = useMemo(
    () => members.filter((m) => m.status === "suspended").length,
    [members],
  );
  const pendingInviteCount = useMemo(
    () => invitations.filter((i) => i.status === "pending").length,
    [invitations],
  );
  const legacyMemberCount = useMemo(
    () => members.filter((m) => m.status === "active" && m.role === "member").length,
    [members],
  );

  const filteredMembers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return members.filter((member) => {
      if (statusFilter !== "all" && member.status !== statusFilter) return false;
      if (roleFilter !== "all" && member.role !== roleFilter) return false;
      if (!q) return true;
      return (
        (member.userName ?? "").toLowerCase().includes(q) ||
        member.userEmail.toLowerCase().includes(q) ||
        (member.phone ?? "").toLowerCase().includes(q)
      );
    });
  }, [members, search, roleFilter, statusFilter]);

  return (
    <div className="space-y-4">
      {canManageMembers && legacyMemberCount > 0 ? (
        <div className="flex items-start gap-2.5 rounded-lg border border-warning/35 bg-warning-soft px-4 py-3 text-xs text-warning">
          <AlertTriangleIcon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <p>
            Esta empresa possui <strong>{legacyMemberCount}</strong> usuário(s) ativo(s) com o
            perfil <strong>Membro (legado)</strong>, que mantém acesso amplo ao backoffice. Para
            novos colaboradores comerciais ou de campo, utilize sempre <strong>Vendedor</strong> ou{" "}
            <strong>Técnico</strong>.
          </p>
        </div>
      ) : null}

      {canManageInvitations || canManageMembers ? (
        <div className="flex flex-wrap items-center gap-2 border-b pb-3">
          <Button
            type="button"
            size="sm"
            variant={activeTab === "members" ? "default" : "outline"}
            onClick={() => setActiveTab("members")}
          >
            Equipe ({activeCount} ativo{activeCount === 1 ? "" : "s"}
            {suspendedCount > 0 ? ` · ${suspendedCount} susp.` : ""})
          </Button>
          {canManageInvitations ? (
            <Button
              type="button"
              size="sm"
              variant={activeTab === "invitations" ? "default" : "outline"}
              onClick={() => setActiveTab("invitations")}
            >
              Convites ({pendingInviteCount} pendente{pendingInviteCount === 1 ? "" : "s"})
            </Button>
          ) : null}
          {canManageMembers ? (
            <Button
              type="button"
              size="sm"
              variant={activeTab === "audit" ? "default" : "outline"}
              onClick={() => setActiveTab("audit")}
            >
              Auditoria ({auditEvents.length})
            </Button>
          ) : null}
        </div>
      ) : null}

      {activeTab === "members" ? (
        <div className="space-y-4">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <SearchIcon
                className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar por nome, e-mail ou telefone..."
                className="pl-9"
              />
            </div>

            <Select
              value={roleFilter}
              onValueChange={(v) => setRoleFilter(v as CompanyRole | "all")}
            >
              <SelectTrigger className="w-full sm:w-48">
                <SelectValue placeholder="Filtrar perfil" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todos os perfis</SelectItem>
                <SelectItem value="admin">{companyRoleLabels.admin}</SelectItem>
                <SelectItem value="sales">{companyRoleLabels.sales}</SelectItem>
                <SelectItem value="technician">{companyRoleLabels.technician}</SelectItem>
                <SelectItem value="member">{companyRoleLabels.member}</SelectItem>
              </SelectContent>
            </Select>

            <Select
              value={statusFilter}
              onValueChange={(v) => setStatusFilter(v as "active" | "suspended" | "all")}
            >
              <SelectTrigger className="w-full sm:w-40">
                <SelectValue placeholder="Status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="active">Ativos ({activeCount})</SelectItem>
                <SelectItem value="suspended">Suspensos ({suspendedCount})</SelectItem>
                <SelectItem value="all">Todos ({members.length})</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <MembersTable
            members={filteredMembers}
            currentUserId={currentUserId}
            canManage={canManageMembers}
          />
        </div>
      ) : null}

      {activeTab === "invitations" && canManageInvitations ? (
        <PendingInvitesCard invitations={invitations} />
      ) : null}

      {activeTab === "audit" && canManageMembers ? (
        <AccessAuditCard events={auditEvents} />
      ) : null}
    </div>
  );
}
