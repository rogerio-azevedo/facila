import { PageHeader } from "@/components/page-header";
import { InviteModal } from "@/components/team/invite-modal";
import { UsersWorkspace } from "@/components/team/users-workspace";
import { listCompanyAccessEvents } from "@/server/dal/company-access-events";
import { listInvitationSummariesByCompanyId } from "@/server/dal/company-invitations";
import { listMembersWithUsers } from "@/server/dal/company-members";
import { can } from "@/server/policies";
import { requireCompanyPagePermission } from "@/server/policies/page-guard";

export default async function UsersPage() {
  const ctx = await requireCompanyPagePermission("company-members:read");
  const canManageMembers = can(ctx, "company-members:manage");
  const canManageInvitations = can(ctx, "company-invitations:manage");

  const [members, invitations, auditEvents] = await Promise.all([
    listMembersWithUsers(ctx.companyId),
    canManageInvitations ? listInvitationSummariesByCompanyId(ctx.companyId) : Promise.resolve([]),
    canManageMembers ? listCompanyAccessEvents(ctx.companyId, 60) : Promise.resolve([]),
  ]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Usuários"
        description={
          canManageMembers
            ? "Gerencie perfis, convites, suspensões e auditoria de acessos desta empresa."
            : "Visualização mínima da equipe vinculada à empresa."
        }
        actions={canManageInvitations ? <InviteModal /> : null}
      />

      <UsersWorkspace
        members={members}
        invitations={invitations}
        auditEvents={auditEvents}
        currentUserId={ctx.userId}
        canManageMembers={canManageMembers}
        canManageInvitations={canManageInvitations}
      />
    </div>
  );
}
