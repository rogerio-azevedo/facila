import type { MobileServiceOrderDto, MobileSyncPullResponse } from "@facila/shared";
import { NextResponse } from "next/server";

import { listAddressesByIdsInternal } from "@/server/dal/addresses";
import { getMonthlyAiUsageSummaryInternal } from "@/server/dal/ai-usage-logs";
import { getClientContactInfoInternal } from "@/server/dal/clients";
import {
  DEFAULT_GEMINI_MODEL,
  DEFAULT_MONTHLY_AI_QUOTA,
  getCompanyAiSettingsInternal,
} from "@/server/dal/company-ai-settings";
import { touchMobileSessionSync } from "@/server/dal/mobile-sessions";
import { listActiveProductsPublicForCompanyInternal } from "@/server/dal/products";
import { listActiveServicesPublicForCompanyInternal } from "@/server/dal/service-catalog";
import { listServiceOrderAttachments } from "@/server/dal/service-order-attachments";
import { listServiceOrderChecklists } from "@/server/dal/service-order-checklists";
import { listServiceOrderEvents } from "@/server/dal/service-order-events";
import { listServiceOrderItems } from "@/server/dal/service-order-items";
import { getServiceOrderTypeByIdInternal } from "@/server/dal/service-order-types";
import { listServiceOrdersForMobileSyncInternal } from "@/server/dal/service-orders";
import { listStockBalancesForCompanyInternal } from "@/server/dal/stock-balances";
import { listTechnicianStockLocationsInternal } from "@/server/dal/stock-locations";
import { authenticateMobileRequest, MobileAuthError } from "@/server/mobile/auth";
import { getServiceOrderAttachmentSignedUrl } from "@/server/storage/r2-service-orders";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const actor = await authenticateMobileRequest(request);
    const url = new URL(request.url);
    const sinceParam = url.searchParams.get("since");
    const sinceDate = sinceParam ? new Date(sinceParam) : null;
    const validSince =
      sinceDate && !Number.isNaN(sinceDate.getTime()) ? sinceDate : null;

    const serverTime = new Date().toISOString();

    const [orders, vanLocations, products, services, aiSettings, aiUsage] =
      await Promise.all([
        listServiceOrdersForMobileSyncInternal(actor, validSince),
        listTechnicianStockLocationsInternal(actor.companyId, actor.userId),
        listActiveProductsPublicForCompanyInternal(actor.companyId),
        listActiveServicesPublicForCompanyInternal(actor.companyId),
        getCompanyAiSettingsInternal(actor.companyId),
        getMonthlyAiUsageSummaryInternal(actor.companyId),
      ]);

    const vanLocationIds = vanLocations.map((l) => l.id);
    const addressIds = [
      ...new Set(
        orders.map((o) => o.addressId).filter((id): id is string => Boolean(id)),
      ),
    ];
    const clientIds = [...new Set(orders.map((o) => o.clientId))];
    const typeIds = [
      ...new Set(orders.map((o) => o.typeId).filter((id): id is string => Boolean(id))),
    ];

    const [vanBalances, addresses, clients, types] = await Promise.all([
      listStockBalancesForCompanyInternal(actor.companyId, vanLocationIds),
      listAddressesByIdsInternal(addressIds, actor.companyId),
      Promise.all(clientIds.map((cid) => getClientContactInfoInternal(cid, actor.companyId))),
      Promise.all(typeIds.map((tid) => getServiceOrderTypeByIdInternal(tid, actor.companyId))),
    ]);

    const addressById = new Map(addresses.map((a) => [a.id, a] as const));
    const clientById = new Map(
      clients
        .filter((c): c is NonNullable<typeof c> => Boolean(c))
        .map((c) => [c.id, c] as const),
    );
    const typeById = new Map(
      types
        .filter((t): t is NonNullable<typeof t> => Boolean(t))
        .map((t) => [t.id, t] as const),
    );
    const productById = new Map(products.map((p) => [p.id, p] as const));
    const locationById = new Map(vanLocations.map((l) => [l.id, l] as const));

    const appUrl = (process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000").replace(
      /\/$/,
      "",
    );

    const orderDtos: MobileServiceOrderDto[] = await Promise.all(
      orders.map(async (order) => {
        const [items, checklists, events, attachments] = await Promise.all([
          listServiceOrderItems(order.id, actor.companyId),
          listServiceOrderChecklists(order.id, actor.companyId),
          listServiceOrderEvents(order.id, actor.companyId),
          listServiceOrderAttachments(order.id, actor.companyId),
        ]);

        const signedAttachments = await Promise.all(
          attachments.map(async (att) => ({
            id: att.id,
            kind: att.kind,
            visibility: att.visibility,
            fileName: att.fileName,
            mimeType: att.mimeType,
            caption: att.caption,
            url: await getServiceOrderAttachmentSignedUrl(att.fileKey),
            createdAt: att.createdAt.toISOString(),
          })),
        );

        const addr = order.addressId ? addressById.get(order.addressId) : undefined;
        const client = clientById.get(order.clientId);
        const osType = order.typeId ? typeById.get(order.typeId) : undefined;

        return {
          id: order.id,
          code: order.code,
          title: order.title,
          description: order.description,
          status: order.status,
          priority: order.priority,
          publicToken: order.publicToken,
          publicUrl: `${appUrl}/os/${order.publicToken}`,
          typeName: osType?.name ?? null,
          defaultBillingMode: osType?.defaultBillingMode ?? "billable_now",
          clientId: order.clientId,
          clientName: client?.name ?? "Cliente",
          clientPhone: client?.phone ?? null,
          addressLabel: addr
            ? `${addr.street}, ${addr.number}${addr.complement ? ` - ${addr.complement}` : ""} — ${addr.neighborhood}, ${addr.city}/${addr.state}`
            : null,
          latitude: addr?.latitude ?? null,
          longitude: addr?.longitude ?? null,
          assignedTechnicianId: order.assignedTechnicianId,
          scheduledStartAt: order.scheduledStartAt
            ? order.scheduledStartAt.toISOString()
            : null,
          scheduledEndAt: order.scheduledEndAt ? order.scheduledEndAt.toISOString() : null,
          estimatedDurationMinutes: order.estimatedDurationMinutes,
          slaResolutionDueAt: order.slaResolutionDueAt
            ? order.slaResolutionDueAt.toISOString()
            : null,
          enRouteAt: order.enRouteAt ? order.enRouteAt.toISOString() : null,
          checkedInAt: order.checkedInAt ? order.checkedInAt.toISOString() : null,
          completedAt: order.completedAt ? order.completedAt.toISOString() : null,
          laborMinutes: order.laborMinutes,
          technicalReport: order.technicalReport,
          customerSummary: order.customerSummary,
          customerSignedAt: order.customerSignedAt
            ? order.customerSignedAt.toISOString()
            : null,
          customerSignedByName: order.customerSignedByName,
          updatedAt: order.updatedAt.toISOString(),
          // DTO sem unitCost (isolamento de técnico!)
          items: items.map((i) => ({
            id: i.id,
            itemKind: i.itemKind,
            productId: i.productId,
            serviceCatalogId: i.serviceCatalogId,
            description: i.description,
            unit: i.unit,
            quantity: Number(i.quantity),
            unitPrice: Number(i.unitPrice),
            totalPrice: Number(i.totalPrice),
            serialNumbers: i.serialNumbers,
            billingMode: i.billingMode,
            approvalStatus: i.approvalStatus,
          })),
          checklists: checklists.map((c) => ({
            id: c.id,
            title: c.title,
            items: c.items,
            completedCount: c.completedCount,
            totalCount: c.totalCount,
            hasNonConformity: c.hasNonConformity,
            updatedAt: c.updatedAt.toISOString(),
          })),
          events: events.slice(0, 40).map((e) => ({
            id: e.id,
            eventType: e.eventType,
            visibility: e.visibility,
            actorLabel: e.actorLabel,
            message: e.message,
            createdAt: e.createdAt.toISOString(),
          })),
          attachments: signedAttachments,
        };
      }),
    );

    const vanStock = vanBalances
      .map((balance) => {
        const prod = productById.get(balance.productId);
        const loc = locationById.get(balance.locationId);
        if (!prod || !loc) return null;
        return {
          locationId: loc.id,
          locationName: loc.name,
          productId: prod.id,
          sku: prod.sku,
          name: prod.name,
          unit: prod.unit,
          quantity: Number(balance.quantity),
          salePrice: Number(prod.unitPrice),
          trackSerial: prod.tracksSerialNumber,
        };
      })
      .filter((row): row is NonNullable<typeof row> => Boolean(row));

    await touchMobileSessionSync(actor.sessionId);

    const aiMode = aiSettings?.mode ?? "platform_included";
    const response: MobileSyncPullResponse = {
      serverTime,
      fullSync: !validSince,
      orders: orderDtos,
      vanStock,
      catalog: {
        products: products.map((p) => ({
          id: p.id,
          sku: p.sku,
          name: p.name,
          unit: p.unit,
          salePrice: Number(p.unitPrice),
          trackSerial: p.tracksSerialNumber,
        })),
        services: services.map((s) => ({
          id: s.id,
          code: s.code,
          name: s.name,
          unit: s.unit,
          unitPrice: Number(s.unitPrice),
        })),
      },
      aiQuota: {
        enabled: aiSettings?.enabled ?? true,
        voiceCloseEnabled: aiSettings?.voiceCloseEnabled ?? true,
        mode: aiMode,
        model: aiSettings?.model ?? DEFAULT_GEMINI_MODEL,
        usedThisMonth:
          aiMode === "platform_included"
            ? aiUsage.platformIncludedCount
            : aiUsage.byokCount,
        monthlyLimit:
          aiMode === "platform_included"
            ? (aiSettings?.monthlyIncludedQuota ?? DEFAULT_MONTHLY_AI_QUOTA)
            : null,
      },
    };

    return NextResponse.json(response, { status: 200 });
  } catch (error) {
    if (error instanceof MobileAuthError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Erro ao sincronizar dados." },
      { status: 500 },
    );
  }
}
