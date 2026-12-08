import Link from "next/link";

import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { type CertificateExpiryStatus } from "@/lib/certificate-cnpj";
import { formatDate } from "@/lib/format-currency";
import { formatDocument } from "@/lib/format-document";
import {
  ISSUER_PROXY_STATUS_LABELS,
  type IssuerCertificateMode,
  type IssuerProxyStatus,
} from "@/lib/issuer-proxy";
import type { IssuerTaxRegime } from "@/lib/nfse-tributacao-options";
import { issuerEnvironmentLabels, issuerStatusLabels } from "@/schemas/issuers";

const TAX_REGIME_LABELS: Record<IssuerTaxRegime, string> = {
  mei: "MEI",
  simples_nacional: "Simples Nacional",
  lucro_presumido: "Lucro Presumido",
  lucro_real: "Lucro Real",
};

export type IssuerTableRow = {
  id: string;
  legalName: string;
  tradeName: string | null;
  cnpj: string;
  municipalityName: string;
  municipalityUf: string;
  taxRegime: IssuerTaxRegime;
  environment: "homologacao" | "producao";
  status: "active" | "inactive";
  isDefault: boolean;
  certificateMode: IssuerCertificateMode;
  proxyIssuerName: string | null;
  effectiveProxyStatus: IssuerProxyStatus | null;
  proxyAuthorizationExpiresAt: Date | null;
  delegatedCount: number;
  certificateExpiresAt: Date | null;
  certificateUploadedAt: Date | null;
  certificateExpiryStatus: CertificateExpiryStatus | null;
};

type IssuersTableProps = {
  rows: IssuerTableRow[];
};

function renderCertificateCell(row: IssuerTableRow) {
  if (row.certificateMode === "delegated_issuer") {
    const status = row.effectiveProxyStatus ?? "pending_grant";
    const statusColor =
      status === "active"
        ? "text-emerald-700 dark:text-emerald-400"
        : status === "expired" || status === "revoked"
          ? "text-destructive"
          : "text-amber-700 dark:text-amber-400";

    return (
      <div className="space-y-0.5 text-xs">
        <p className={`font-medium ${statusColor}`}>{ISSUER_PROXY_STATUS_LABELS[status]}</p>
        <p className="text-muted-foreground">
          Via {row.proxyIssuerName ?? "procurador"}
          {status === "active" && row.proxyAuthorizationExpiresAt
            ? ` · até ${formatDate(new Date(row.proxyAuthorizationExpiresAt))}`
            : ""}
        </p>
      </div>
    );
  }

  if (!row.certificateUploadedAt) {
    return <span className="text-xs text-muted-foreground">Sem certificado</span>;
  }

  const label =
    row.certificateExpiryStatus === "expired"
      ? "Expirado"
      : row.certificateExpiryStatus === "expiring_soon" && row.certificateExpiresAt
        ? `Expira em ${formatDate(new Date(row.certificateExpiresAt))}`
        : row.certificateExpiresAt
          ? `Válido até ${formatDate(new Date(row.certificateExpiresAt))}`
          : "Configurado";

  const color =
    row.certificateExpiryStatus === "expired"
      ? "text-destructive font-medium"
      : row.certificateExpiryStatus === "expiring_soon"
        ? "text-amber-700 dark:text-amber-400 font-medium"
        : "text-foreground";

  return (
    <div className="space-y-0.5 text-xs">
      <p className={color}>{label}</p>
      {row.delegatedCount > 0 ? (
        <p className="text-primary">Procurador de {row.delegatedCount} emissor(es)</p>
      ) : null}
    </div>
  );
}

export function IssuersTable({ rows }: IssuersTableProps) {
  return (
    <div className="rounded-lg border bg-card">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="h-9 py-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">
              Emissor
            </TableHead>
            <TableHead className="h-9 py-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">
              CNPJ
            </TableHead>
            <TableHead className="h-9 py-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">
              Regime
            </TableHead>
            <TableHead className="h-9 py-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">
              Município
            </TableHead>
            <TableHead className="h-9 py-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">
              Ambiente
            </TableHead>
            <TableHead className="h-9 py-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">
              Certificado / Procuração
            </TableHead>
            <TableHead className="h-9 py-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">
              Status
            </TableHead>
            <TableHead className="h-9 py-2 text-right text-xs font-medium tracking-wide text-muted-foreground uppercase">
              Ações
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.length === 0 ? (
            <TableRow>
              <TableCell colSpan={8} className="h-24 text-center text-muted-foreground">
                Nenhum emissor cadastrado
              </TableCell>
            </TableRow>
          ) : (
            rows.map((row) => (
              <TableRow key={row.id}>
                <TableCell className="py-2 font-medium">
                  {row.legalName}
                  {row.isDefault ? (
                    <span className="ml-2 rounded bg-primary/10 px-1.5 py-0.5 text-xs text-primary">
                      Padrão
                    </span>
                  ) : null}
                  {row.tradeName ? (
                    <p className="text-xs text-muted-foreground">{row.tradeName}</p>
                  ) : null}
                </TableCell>
                <TableCell className="py-2">{formatDocument(row.cnpj, "organization")}</TableCell>
                <TableCell className="py-2">
                  <span className="rounded bg-secondary px-2 py-0.5 text-xs font-medium text-secondary-foreground">
                    {TAX_REGIME_LABELS[row.taxRegime]}
                  </span>
                </TableCell>
                <TableCell className="py-2">
                  {row.municipalityName}/{row.municipalityUf}
                </TableCell>
                <TableCell className="py-2">{issuerEnvironmentLabels[row.environment]}</TableCell>
                <TableCell className="py-2">{renderCertificateCell(row)}</TableCell>
                <TableCell className="py-2">{issuerStatusLabels[row.status]}</TableCell>
                <TableCell className="py-2 text-right">
                  <Button asChild size="sm">
                    <Link href={`/issuers/${row.id}`}>Abrir</Link>
                  </Button>
                </TableCell>
              </TableRow>
            ))
          )}
        </TableBody>
      </Table>
    </div>
  );
}
