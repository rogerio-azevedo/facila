import { PageHeader } from "@/components/page-header";
import { InviteModal } from "@/components/team/invite-modal";
import { MembersTable } from "@/components/team/members-table";
import { PendingInvitesCard } from "@/components/team/pending-invites-card";
import { listInvitationSummariesByCompanyId } from "@/server/dal/company-invitations";
import { listMembersWithUsers } from "@/server/dal/company-members";
import { can } from "@/server/policies";
import { requireCompanyPagePermission } from "@/server/policies/page-guard";

export default async function UsersPage() {
  const ctx = await requireCompanyPagePermission("company-members:read");
  const canManageMembers = can(ctx, "company-members:manage");
  const canManageInvitations = can(ctx, "company-invitations:manage");

  const [members, invitations] = await Promise.all([
    listMembersWithUsers(ctx.companyId),
    canManageInvitations ? listInvitationSummariesByCompanyId(ctx.companyId) : Promise.resolve([]),
  ]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Usuários"
        description={
          canManageMembers
            ? "Gerencie os acessos da equipe, convites, suspensões e auditoria desta empresa."
            : "Visualização da equipe vinculada à empresa."
        }
        actions={canManageInvitations ? <InviteModal /> : null}
      />

      <div className="space-y-6">
        <MembersTable
          members={members}
          currentUserId={ctx.userId}
          canManage={canManageMembers}
        />

        {canManageInvitations ? <PendingInvitesCard invitations={invitations} /> : null}
      </div>
    </div>
  );
}
