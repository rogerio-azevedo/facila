import { notFound, redirect } from "next/navigation";
import QRCode from "qrcode";

import { AssetQrLabelPrint } from "@/components/assets/asset-qr-label-print";
import { getAssetUnitById } from "@/server/dal/asset-units";
import { getClientContactInfoInternal } from "@/server/dal/clients";
import { getCompanyById } from "@/server/dal/companies";
import { requireCompanyContext } from "@/server/dal/context";
import { can } from "@/server/policies";

type Props = {
  params: Promise<{ id: string }>;
};

export default async function AssetQrLabelPage({ params }: Props) {
  const { id } = await params;
  const ctx = await requireCompanyContext();
  if (!can(ctx, "asset-units:read")) {
    redirect("/dashboard");
  }

  const asset = await getAssetUnitById(id);
  if (!asset) {
    notFound();
  }

  const [company, client] = await Promise.all([
    getCompanyById(ctx.companyId),
    asset.clientId
      ? getClientContactInfoInternal(asset.clientId, ctx.companyId)
      : Promise.resolve(null),
  ]);

  const appUrl = (process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000").replace(
    /\/$/,
    "",
  );
  const qrUrl = `${appUrl}/qr/${asset.qrCodeToken}`;
  const qrDataUrl = await QRCode.toDataURL(qrUrl, {
    width: 240,
    margin: 1,
    color: { dark: "#003366", light: "#FFFFFF" },
  });

  return (
    <AssetQrLabelPrint
      companyName={company?.name ?? "Facila"}
      companyPhone={company?.phone ?? null}
      assetName={asset.name}
      serialNumber={asset.serialNumber}
      clientName={client?.name ?? null}
      qrUrl={qrUrl}
      qrDataUrl={qrDataUrl}
    />
  );
}
