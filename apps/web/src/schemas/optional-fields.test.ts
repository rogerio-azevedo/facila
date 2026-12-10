import { describe, expect, it } from "vitest";

import { assetUnitSchema } from "@/schemas/asset-units";
import { contractServicePlanCreateSchema } from "@/schemas/contract-service-plans";
import { issuerNfeSettingsSchema } from "@/schemas/issuer-nfe-settings";
import { productSchema } from "@/schemas/products";
import { salesOrderSchema } from "@/schemas/sales-orders";
import { serviceCatalogSchema } from "@/schemas/service-catalog";
import { serviceOrderItemCreateSchema } from "@/schemas/service-order-items";
import { serviceOrderTypeSchema } from "@/schemas/service-order-types";
import { serviceOrderCreateSchema, serviceOrderReportSchema } from "@/schemas/service-orders";
import { stockLocationSchema } from "@/schemas/stock-locations";
import { stockMovementCreateSchema } from "@/schemas/stock-movements";

const SAMPLE_UUID = "11111111-1111-4111-8111-111111111111";

describe("Zod 4 optional union schemas", () => {
  it("parses product creation payload when optional numeric and fiscal fields are omitted", () => {
    const parsed = productSchema.safeParse({
      sku: "XAMPU",
      name: "Shampoo 300ml",
      description: "",
      brand: "Hobety",
      modelName: "nenhum",
      gtin: "7898542695036",
      unit: "UN",
      unitPrice: 100,
      costPrice: 50,
      tracksSerialNumber: false,
      warrantyMonths: 0,
      minStockQty: 1,
      initialStockQty: 1,
      ncm: "33059000",
      cest: "1234567",
      origin: 0,
      cfopInternal: "5102",
      cfopInterstate: "6102",
      csosn: "102",
      icmsCst: "",
      defaultCategoryId: "",
      status: "active",
    });

    expect(parsed.success).toBe(true);
    if (!parsed.success) return;

    expect(parsed.data.sku).toBe("XAMPU");
    expect(parsed.data.netWeightKg).toBeNull();
    expect(parsed.data.grossWeightKg).toBeNull();
    expect(parsed.data.icmsRate).toBeNull();
    expect(parsed.data.icmsReductionPercent).toBeNull();
    expect(parsed.data.ipiRate).toBeNull();
    expect(parsed.data.defaultCategoryId).toBeNull();
    expect(parsed.data.icmsCst).toBeNull();
    expect(parsed.data.gtin).toBe("7898542695036");
  });

  it("normalizes omitted, empty, null and valid values on product optional fields", () => {
    const omitted = productSchema.safeParse({
      sku: "SKU-01",
      name: "Produto mínimo",
      unitPrice: 10,
    });
    expect(omitted.success).toBe(true);
    if (omitted.success) {
      expect(omitted.data.defaultCategoryId).toBeNull();
      expect(omitted.data.netWeightKg).toBeNull();
    }

    const withValues = productSchema.safeParse({
      sku: "SKU-02",
      name: "Produto completo",
      unitPrice: 25,
      netWeightKg: "0.35",
      icmsRate: 18,
      defaultCategoryId: SAMPLE_UUID,
    });
    expect(withValues.success).toBe(true);
    if (withValues.success) {
      expect(withValues.data.netWeightKg).toBe(0.35);
      expect(withValues.data.icmsRate).toBe(18);
      expect(withValues.data.defaultCategoryId).toBe(SAMPLE_UUID);
    }

    const invalid = productSchema.safeParse({
      sku: "SKU-03",
      name: "Produto inválido",
      unitPrice: 25,
      icmsRate: -1,
    });
    expect(invalid.success).toBe(false);
  });

  it("accepts omitted optional union fields across stock, sales, service and NF-e schemas", () => {
    const stockMovement = stockMovementCreateSchema.safeParse({
      productId: SAMPLE_UUID,
      locationId: SAMPLE_UUID,
      movementType: "in_purchase",
      quantity: 5,
    });
    expect(stockMovement.success).toBe(true);
    if (stockMovement.success) {
      expect(stockMovement.data.unitCost).toBeNull();
    }

    const stockLocation = stockLocationSchema.safeParse({
      name: "Almoxarifado Central",
    });
    expect(stockLocation.success).toBe(true);
    if (stockLocation.success) {
      expect(stockLocation.data.technicianUserId).toBeNull();
    }

    const salesOrder = salesOrderSchema.safeParse({
      clientId: SAMPLE_UUID,
    });
    expect(salesOrder.success).toBe(true);
    if (salesOrder.success) {
      expect(salesOrder.data.issuerId).toBeNull();
      expect(salesOrder.data.stockLocationId).toBeNull();
      expect(salesOrder.data.volumesCount).toBeNull();
      expect(salesOrder.data.firstDueDate).toBeNull();
    }

    const serviceCatalog = serviceCatalogSchema.safeParse({
      code: "SRV-01",
      name: "Instalação padrão",
      unitPrice: 150,
    });
    expect(serviceCatalog.success).toBe(true);
    if (serviceCatalog.success) {
      expect(serviceCatalog.data.issuerServiceProfileId).toBeNull();
      expect(serviceCatalog.data.defaultCategoryId).toBeNull();
    }

    const serviceOrder = serviceOrderCreateSchema.safeParse({
      title: "Visita técnica",
      clientId: SAMPLE_UUID,
    });
    expect(serviceOrder.success).toBe(true);
    if (serviceOrder.success) {
      expect(serviceOrder.data.addressId).toBeNull();
      expect(serviceOrder.data.assignedTechnicianId).toBeNull();
      expect(serviceOrder.data.scheduledStartAt).toBeNull();
    }

    const serviceOrderReport = serviceOrderReportSchema.safeParse({
      serviceOrderId: SAMPLE_UUID,
    });
    expect(serviceOrderReport.success).toBe(true);
    if (serviceOrderReport.success) {
      expect(serviceOrderReport.data.laborMinutes).toBeNull();
    }

    const assetUnit = assetUnitSchema.safeParse({
      name: "Câmera IP Bullet",
    });
    expect(assetUnit.success).toBe(true);
    if (assetUnit.success) {
      expect(assetUnit.data.productId).toBeNull();
      expect(assetUnit.data.installedAt).toBeNull();
      expect(assetUnit.data.warrantyEndsAt).toBeNull();
    }

    const preventivePlan = contractServicePlanCreateSchema.safeParse({
      contractId: SAMPLE_UUID,
      name: "Preventiva mensal",
      nextRunDate: "2026-12-15",
    });
    expect(preventivePlan.success).toBe(true);
    if (preventivePlan.success) {
      expect(preventivePlan.data.typeId).toBeNull();
      expect(preventivePlan.data.defaultTechnicianId).toBeNull();
    }

    const serviceOrderType = serviceOrderTypeSchema.safeParse({
      name: "Corretiva",
    });
    expect(serviceOrderType.success).toBe(true);
    if (serviceOrderType.success) {
      expect(serviceOrderType.data.defaultChecklistTemplateId).toBeNull();
    }

    const serviceOrderItem = serviceOrderItemCreateSchema.safeParse({
      serviceOrderId: SAMPLE_UUID,
      itemKind: "product",
      description: "Cabo UTP 10m",
      quantity: 1,
    });
    expect(serviceOrderItem.success).toBe(true);
    if (serviceOrderItem.success) {
      expect(serviceOrderItem.data.productId).toBeNull();
    }

    const issuerNfe = issuerNfeSettingsSchema.safeParse({
      issuerId: SAMPLE_UUID,
      crt: 1,
    });
    expect(issuerNfe.success).toBe(true);
    if (issuerNfe.success) {
      expect(issuerNfe.data.nextNumberOverride).toBeNull();
    }
  });
});
