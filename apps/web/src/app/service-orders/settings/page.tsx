import { redirect } from "next/navigation";

import { ServiceOrdersSettingsWorkspace } from "@/components/service-orders/service-orders-settings-workspace";
import { listChecklistTemplates } from "@/server/dal/checklist-templates";
import { requireCompanyContext } from "@/server/dal/context";
import { listServiceOrderTypes } from "@/server/dal/service-order-types";
import { can } from "@/server/policies";

export default async function ServiceOrdersSettingsPage() {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "service-orders:manage")) {
    redirect("/field");
  }

  const [types, checklists] = await Promise.all([
    listServiceOrderTypes(),
    listChecklistTemplates(),
  ]);

  return <ServiceOrdersSettingsWorkspace types={types} checklists={checklists} />;
}
