import { forbidden, notFound, redirect } from "next/navigation";

import { AccountDetailClient } from "@/components/crm/account-detail-client";
import { ensureCrmInitializedForCompany } from "@/server/crm/bootstrap";
import { getClient360SummaryInternal } from "@/server/crm/erp-handoff-service";
import { ForbiddenError } from "@/server/dal/context";
import { getCrmAccountById } from "@/server/dal/crm-accounts";
import { listCrmContactsByAccountId } from "@/server/dal/crm-contacts";
import { listCrmLocationsByAccountId } from "@/server/dal/crm-locations";
import { listCrmOpportunities } from "@/server/dal/crm-opportunities";
import { requireCompanyPagePermission } from "@/server/policies/page-guard";

type AccountPageProps = {
  params: Promise<{ id: string }>;
};

export default async function CrmAccountDetailPage({ params }: AccountPageProps) {
  const ctx = await requireCompanyPagePermission("crm:read");

  const [{ id }, bundle] = await Promise.all([
    params,
    ensureCrmInitializedForCompany(ctx.companyId),
  ]);

  if (!bundle.settings.enabled) {
    redirect("/crm");
  }

  let account: Awaited<ReturnType<typeof getCrmAccountById>> = null;
  let scopeForbidden = false;
  try {
    account = await getCrmAccountById(id);
  } catch (err) {
    if (err instanceof ForbiddenError) {
      scopeForbidden = true;
    } else {
      throw err;
    }
  }
  if (scopeForbidden) forbidden();
  if (!account) notFound();

  const [contacts, locations, opportunities, client360] = await Promise.all([
    listCrmContactsByAccountId(account.id),
    listCrmLocationsByAccountId(account.id),
    listCrmOpportunities({ accountId: account.id, limit: 100 }),
    account.clientId
      ? getClient360SummaryInternal(ctx.companyId, account.clientId)
      : Promise.resolve(null),
  ]);

  const stageNameById = new Map(bundle.stages.map((s) => [s.id, s.name] as const));
  const primaryLocation = locations[0] ?? null;

  return (
    <AccountDetailClient
      account={{
        id: account.id,
        name: account.name,
        tradeName: account.tradeName,
        normalizedDocument: account.normalizedDocument,
        clientId: account.clientId,
        origin: account.origin,
        segment: account.segment,
        phone: account.phone,
        email: account.email,
        website: account.website,
        notes: account.notes,
      }}
      contacts={contacts.map((c) => ({
        id: c.id,
        name: c.name,
        roleTitle: c.roleTitle,
        phone: c.phone,
        email: c.email,
        isPrimary: c.isPrimary,
      }))}
      location={
        primaryLocation
          ? {
              label: primaryLocation.label,
              street: primaryLocation.street,
              number: primaryLocation.number,
              complement: primaryLocation.complement,
              neighborhood: primaryLocation.neighborhood,
              city: primaryLocation.city,
              state: primaryLocation.state,
              postalCode: primaryLocation.postalCode,
              latitude: primaryLocation.latitude,
              longitude: primaryLocation.longitude,
              geocodeStatus: primaryLocation.geocodeStatus,
            }
          : null
      }
      opportunities={opportunities.map((o) => ({
        id: o.id,
        title: o.title,
        status: o.status,
        stageName: stageNameById.get(o.stageId) ?? o.status,
        saleType: o.saleType,
        estimatedOneTimeAmount:
          o.estimatedOneTimeAmount !== null ? Number(o.estimatedOneTimeAmount) : null,
        estimatedMrrAmount: o.estimatedMrrAmount !== null ? Number(o.estimatedMrrAmount) : null,
        conversionStatus: o.conversionStatus,
      }))}
      client360={client360}
    />
  );
}
