import { CrmSettingsClient } from "@/components/crm/crm-settings-client";
import { ensureCrmInitializedForCompany } from "@/server/crm/bootstrap";
import { requireCompanyPagePermission } from "@/server/policies/page-guard";

export default async function CrmSettingsPage() {
  const ctx = await requireCompanyPagePermission("crm:settings:manage");

  const bundle = await ensureCrmInitializedForCompany(ctx.companyId);

  return (
    <CrmSettingsClient
      settings={{
        enabled: bundle.settings.enabled,
        allowSalesCreateClient: bundle.settings.allowSalesCreateClient,
        allowSalesViewTeamAnalytics: bundle.settings.allowSalesViewTeamAnalytics,
        defaultFirstResponseSlaMinutes: bundle.settings.defaultFirstResponseSlaMinutes,
        inactiveClientDays: bundle.settings.inactiveClientDays,
        proposalValidDaysDefault: bundle.settings.proposalValidDaysDefault,
        whatsappDefaultTemplate: bundle.settings.whatsappDefaultTemplate,
        proposalTermsDefault: bundle.settings.proposalTermsDefault,
        proposalEmailSubjectTemplate: bundle.settings.proposalEmailSubjectTemplate,
        proposalEmailBodyTemplate: bundle.settings.proposalEmailBodyTemplate,
        autoMoveStageOnProposalSent: bundle.settings.autoMoveStageOnProposalSent,
        notifyOwnerOnProposalEvents: bundle.settings.notifyOwnerOnProposalEvents,
        allowSalesViewMargin: bundle.settings.allowSalesViewMargin,
        timezone: bundle.settings.timezone,
      }}
      pipelines={bundle.pipelines.map((p) => ({
        id: p.id,
        name: p.name,
        isDefault: p.isDefault,
      }))}
      stages={bundle.stages.map((s) => ({
        id: s.id,
        pipelineId: s.pipelineId,
        name: s.name,
        kind: s.kind,
        probabilityPercent: s.probabilityPercent,
        rottingDays: s.rottingDays,
      }))}
      lossReasons={bundle.lossReasons.map((r) => ({
        id: r.id,
        name: r.name,
        isActive: r.isActive,
      }))}
    />
  );
}
