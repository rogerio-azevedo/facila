import { NfeNumberGapsWorkspace } from "@/components/product-invoices/nfe-number-gaps-workspace";
import { detectNfeNumberGaps } from "@/lib/nfe/number-gaps";
import { getFiscalNumberSequence } from "@/server/dal/fiscal-number-sequences";
import { listEnabledIssuerNfeSettings } from "@/server/dal/issuer-nfe-settings";
import { listIssuerOptions } from "@/server/dal/issuers";
import { listProductInvoiceInutilizations } from "@/server/dal/product-invoice-inutilizations";
import { listProductInvoicesForGapDetection } from "@/server/dal/product-invoices";
import { requireCompanyPagePermission } from "@/server/policies/page-guard";

type NumberGapsPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function NfeNumberGapsPage({ searchParams }: NumberGapsPageProps) {
  await requireCompanyPagePermission("product-invoices:read");
  const params = await searchParams;
  const [enabledSettings, issuers, inutilizations] = await Promise.all([
    listEnabledIssuerNfeSettings(),
    listIssuerOptions(),
    listProductInvoiceInutilizations(),
  ]);

  const issuerMap = new Map(
    issuers.map((i) => [i.id, i.tradeName || i.legalName]),
  );

  const issuerOptions = enabledSettings.map((s) => ({
    id: s.issuerId,
    name: issuerMap.get(s.issuerId) ?? "Emissor",
    defaultEnvironment: s.nfeEnvironment,
    defaultSeries: s.defaultSeries,
  }));

  const selectedIssuerId =
    (typeof params.issuerId === "string" &&
    issuerOptions.some((o) => o.id === params.issuerId)
      ? params.issuerId
      : issuerOptions[0]?.id) ?? "";

  const selectedOption = issuerOptions.find((o) => o.id === selectedIssuerId);
  const environment: "homologacao" | "producao" =
    params.environment === "producao" || params.environment === "homologacao"
      ? params.environment
      : selectedOption?.defaultEnvironment ?? "homologacao";
  const series =
    typeof params.series === "string" && Number(params.series) >= 1
      ? Number(params.series)
      : selectedOption?.defaultSeries ?? 1;

  let detectedGaps: Array<{ start: number; end: number }> = [];
  let maxNumber = 0;

  if (selectedIssuerId) {
    const [rows, seq] = await Promise.all([
      listProductInvoicesForGapDetection(selectedIssuerId, environment, series),
      getFiscalNumberSequence({
        issuerId: selectedIssuerId,
        environment,
        model: "55",
        series,
      }),
    ]);

    const scopedInuts = inutilizations.filter(
      (u) =>
        u.issuerId === selectedIssuerId &&
        u.environment === environment &&
        u.series === series,
    );

    maxNumber = Math.max(seq?.currentNumber ?? 0, ...rows.map((r) => r.number), 0);
    detectedGaps = detectNfeNumberGaps({
      invoices: rows,
      inutilizations: scopedInuts,
    }).map((g) => ({ start: g.startNumber, end: g.endNumber }));
  }

  return (
    <NfeNumberGapsWorkspace
      issuerOptions={issuerOptions}
      selectedIssuerId={selectedIssuerId}
      environment={environment}
      series={series}
      maxNumber={maxNumber}
      detectedGaps={detectedGaps}
      inutilizations={inutilizations.map((u) => ({
        id: u.id,
        issuerName: issuerMap.get(u.issuerId) ?? "Emissor",
        environment: u.environment,
        year: u.year,
        series: u.series,
        startNumber: u.startNumber,
        endNumber: u.endNumber,
        justification: u.justification,
        status: u.status,
        cStat: u.cStat,
        xMotivo: u.xMotivo,
        protocol: u.protocol,
        createdAt: u.createdAt.toISOString(),
      }))}
    />
  );
}
