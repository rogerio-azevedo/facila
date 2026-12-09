import { redirect } from "next/navigation";

import { PreventivePlansWorkspace } from "@/components/service-orders/preventive-plans-workspace";
import { listChecklistTemplates } from "@/server/dal/checklist-templates";
import { listClientOptions } from "@/server/dal/clients";
import { listCompanyTechnicianOptions } from "@/server/dal/company-members";
import { requireCompanyContext } from "@/server/dal/context";
import { listContractServicePlans } from "@/server/dal/contract-service-plans";
import { listActiveContractsForBilling } from "@/server/dal/contracts";
import { listServiceOrderTypes } from "@/server/dal/service-order-types";
import { can } from "@/server/policies";

export default async function PreventivePlansPage() {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "service-orders:manage")) {
    redirect("/service-orders");
  }

  const [plans, activeContracts, clients, types, checklists, technicians] =
    await Promise.all([
      listContractServicePlans(),
      listActiveContractsForBilling(),
      listClientOptions(),
      listServiceOrderTypes(),
      listChecklistTemplates(),
      listCompanyTechnicianOptions(),
    ]);

  const clientById = new Map(clients.map((c) => [c.id, c.name] as const));
  const contractById = new Map(activeContracts.map((c) => [c.id, c] as const));
  const typeById = new Map(types.map((t) => [t.id, t.name] as const));
  const techById = new Map(technicians.map((t) => [t.userId, t.name] as const));

  return (
    <PreventivePlansWorkspace
      plans={plans.map((p) => {
        const contract = contractById.get(p.contractId);
        return {
          id: p.id,
          name: p.name,
          contractId: p.contractId,
          contractName: contract?.name ?? "Contrato",
          clientName: contract ? (clientById.get(contract.clientId) ?? "Cliente") : "Cliente",
          typeName: p.typeId ? (typeById.get(p.typeId) ?? null) : null,
          technicianName: p.defaultTechnicianId
            ? (techById.get(p.defaultTechnicianId) ?? null)
            : null,
          frequency: p.frequency,
          dayOfMonth: p.dayOfMonth,
          leadDays: p.leadDays,
          nextRunDate: p.nextRunDate.toISOString().slice(0, 10),
          lastRunDate: p.lastRunDate ? p.lastRunDate.toISOString().slice(0, 10) : null,
          lastGeneratedOrderId: p.lastGeneratedOrderId,
          active: p.active,
          notes: p.notes,
        };
      })}
      contracts={activeContracts.map((c) => ({
        id: c.id,
        name: c.name,
        clientName: clientById.get(c.clientId) ?? "Cliente",
      }))}
      types={types.map((t) => ({ id: t.id, name: t.name }))}
      checklists={checklists.map((c) => ({ id: c.id, name: c.name }))}
      technicians={technicians.map((t) => ({ userId: t.userId, name: t.name }))}
    />
  );
}
