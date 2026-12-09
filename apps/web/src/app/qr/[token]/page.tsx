import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { PublicAssetQrPortal } from "@/components/public/public-asset-qr-portal";
import { getAddressByIdInternal } from "@/server/dal/addresses";
import { getAssetUnitByQrTokenInternal } from "@/server/dal/asset-units";
import { getClientContactInfoInternal } from "@/server/dal/clients";
import { getCompanyById } from "@/server/dal/companies";
import { listRecentPublicOrdersByAssetIdInternal } from "@/server/dal/service-orders";

export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ token: string }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { token } = await params;
  const asset = await getAssetUnitByQrTokenInternal(token);
  const company = asset ? await getCompanyById(asset.companyId) : null;

  return {
    title: asset
      ? `${asset.name} — Suporte Técnico ${company?.name ?? "Facila"}`
      : "Equipamento não encontrado",
    robots: {
      index: false,
      follow: false,
    },
  };
}

export default async function PublicAssetQrPage({ params }: Props) {
  const { token } = await params;
  const asset = await getAssetUnitByQrTokenInternal(token);

  if (!asset) {
    notFound();
  }

  const [company, client, address, recentOrders] = await Promise.all([
    getCompanyById(asset.companyId),
    asset.clientId
      ? getClientContactInfoInternal(asset.clientId, asset.companyId)
      : Promise.resolve(null),
    asset.addressId
      ? getAddressByIdInternal(asset.addressId, asset.companyId)
      : Promise.resolve(null),
    listRecentPublicOrdersByAssetIdInternal(asset.id, asset.companyId, 5),
  ]);

  if (!company) {
    notFound();
  }

  const addressLabel = address
    ? `${address.street}, ${address.number}${address.complement ? ` - ${address.complement}` : ""} — ${address.neighborhood}, ${address.city}/${address.state}`
    : null;

  return (
    <PublicAssetQrPortal
      qrToken={token}
      company={{
        name: company.name,
        legalName: company.legalName,
        phone: company.phone,
        email: company.email,
        logoUrl: company.logoUrl,
      }}
      asset={{
        name: asset.name,
        brand: asset.brand,
        modelName: asset.modelName,
        serialNumber: asset.serialNumber,
        imeiOrMac: asset.imeiOrMac,
        ownershipType: asset.ownershipType,
        installedAt: asset.installedAt ? asset.installedAt.toISOString().slice(0, 10) : null,
        warrantyEndsAt: asset.warrantyEndsAt
          ? asset.warrantyEndsAt.toISOString().slice(0, 10)
          : null,
        canOpenTicket: Boolean(asset.clientId),
      }}
      clientName={client?.name ?? null}
      addressLabel={addressLabel}
      recentOrders={recentOrders.map((o) => ({
        id: o.id,
        code: o.code,
        title: o.title,
        status: o.status,
        customerSummary: o.customerSummary,
        createdAt: o.createdAt.toISOString(),
      }))}
    />
  );
}
