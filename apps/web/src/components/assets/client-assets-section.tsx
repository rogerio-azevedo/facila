import { CpuIcon, ShieldIcon } from "lucide-react";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { assetOwnershipTypeLabels, assetStatusLabels } from "@/schemas/asset-units";
import type { AssetUnitRecord } from "@/server/dal/asset-units";

type ClientAssetsSectionProps = {
  title?: string;
  description?: string;
  clientId?: string;
  assets: AssetUnitRecord[];
};

export function ClientAssetsSection({
  title = "Equipamentos & Comodato",
  description = "Ativos instalados, números de série e garantias vinculados.",
  clientId,
  assets,
}: ClientAssetsSectionProps) {
  const manageHref = clientId ? `/assets?clientId=${clientId}` : "/assets";

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-2 pb-3">
        <div>
          <CardTitle className="flex items-center gap-2 text-base">
            <CpuIcon className="h-4 w-4 text-primary" />
            {title} ({assets.length})
          </CardTitle>
          <CardDescription>{description}</CardDescription>
        </div>
        <Button variant="outline" size="sm" asChild>
          <Link href={manageHref}>Gerenciar ativos</Link>
        </Button>
      </CardHeader>
      <CardContent className="p-0">
        {assets.length === 0 ? (
          <p className="px-6 py-6 text-sm text-muted-foreground">
            Nenhum equipamento registrado ainda.
          </p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Equipamento</TableHead>
                <TableHead>Série / IMEI</TableHead>
                <TableHead>Regime</TableHead>
                <TableHead>Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {assets.map((asset) => (
                <TableRow key={asset.id}>
                  <TableCell className="font-medium text-foreground">{asset.name}</TableCell>
                  <TableCell className="font-mono text-xs text-muted-foreground">
                    {asset.serialNumber || asset.imeiOrMac || "—"}
                  </TableCell>
                  <TableCell>
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ${
                        asset.ownershipType === "comodato"
                          ? "bg-sky/50 text-navy"
                          : "bg-muted text-muted-foreground"
                      }`}
                    >
                      {asset.ownershipType === "comodato" ? (
                        <ShieldIcon className="h-3 w-3" />
                      ) : null}
                      {assetOwnershipTypeLabels[asset.ownershipType]}
                    </span>
                  </TableCell>
                  <TableCell className="text-xs text-muted-foreground">
                    {assetStatusLabels[asset.status]}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}
