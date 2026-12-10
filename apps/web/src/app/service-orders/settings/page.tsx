import { ServiceOrdersSettingsWorkspace } from "@/components/service-orders/service-orders-settings-workspace";
import { listChecklistTemplates } from "@/server/dal/checklist-templates";
import { listServiceOrderTypes } from "@/server/dal/service-order-types";
import { requireCompanyPagePermission } from "@/server/policies/page-guard";

export default async function ServiceOrdersSettingsPage() {
  await requireCompanyPagePermission("service-orders:manage");

  const [types, checklists] = await Promise.all([
    listServiceOrderTypes(),
    listChecklistTemplates(),
  ]);

  return <ServiceOrdersSettingsWorkspace types={types} checklists={checklists} />;
}
