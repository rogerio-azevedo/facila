import { forbidden } from "next/navigation";

import { InventoryWorkspace } from "@/components/inventory/inventory-workspace";
import { listCompanyTechnicianOptions } from "@/server/dal/company-members";
import { requireCompanyContext } from "@/server/dal/context";
import { listProductOptions } from "@/server/dal/products";
import { listStockBalances } from "@/server/dal/stock-balances";
import {
  ensureDefaultStockLocationForCompany,
  listStockLocations,
} from "@/server/dal/stock-locations";
import { listStockMovements } from "@/server/dal/stock-movements";
import { can } from "@/server/policies";

export default async function InventoryPage() {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "stock-movements:read") && ctx.role !== "technician") {
    forbidden();
  }
  const canManage = can(ctx, "stock-movements:manage");

  if (canManage) {
    await ensureDefaultStockLocationForCompany(ctx.companyId);
  }

  const locations = await listStockLocations();
  const locationIds = locations.map((l) => l.id);

  const [products, balances, movements, technicians] = await Promise.all([
    listProductOptions(),
    locationIds.length > 0 ? listStockBalances({ locationIds }) : Promise.resolve([]),
    can(ctx, "stock-movements:read") ? listStockMovements({ limit: 60 }) : Promise.resolve([]),
    can(ctx, "company-members:directory") ? listCompanyTechnicianOptions() : Promise.resolve([]),
  ]);

  return (
    <InventoryWorkspace
      canManage={canManage}
      isTechnician={ctx.role === "technician"}
      locations={locations}
      products={products}
      balances={balances}
      movements={movements}
      technicians={technicians}
    />
  );
}
