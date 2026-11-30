import { NextResponse } from "next/server";
import { parseNfseXml } from "open-nfse";

import { normalizeNfseXmlForParse } from "@/lib/nfse-normalize";
import { ForbiddenError } from "@/server/dal/context";
import { getIssuerById } from "@/server/dal/issuers";
import { getMunicipalityByIbge } from "@/server/dal/municipalities";
import { getServiceInvoiceById, updateServiceInvoice } from "@/server/dal/service-invoices";
import {
  buildDanfseDownloadFilename,
  buildDanfseStorageFilename,
  generateModernDanfse,
} from "@/server/nfse/danfse-generator";
import {
  getNfseFileDownloadUrl,
  readNfseFile,
  uploadNfseFile,
} from "@/server/storage/r2-certificates";

type RouteContext = {
  params: Promise<{ id: string }>;
};

function errorResponse(message: string, status: number) {
  return NextResponse.json({ error: message }, { status });
}

export async function GET(request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    const invoice = await getServiceInvoiceById(id);

    if (!invoice) {
      return errorResponse("Nota não encontrada", 404);
    }

    const url = new URL(request.url);
    const kind = url.searchParams.get("kind");

    if (kind === "danfse") {
      const isCanceled = invoice.status === "canceled";
      const expectedSuffix = buildDanfseStorageFilename(isCanceled);
      const forceRefresh = url.searchParams.get("refresh") === "1";
      const needsRegeneration =
        Boolean(invoice.nfseXmlKey) &&
        (forceRefresh || !invoice.danfseKey || !invoice.danfseKey.endsWith(expectedSuffix));

      if (needsRegeneration && invoice.nfseXmlKey) {
        try {
          const xmlBuffer = await readNfseFile(invoice.nfseXmlKey);
          const xml = normalizeNfseXmlForParse(xmlBuffer.toString("utf8"));
          const nfse = parseNfseXml(xml);

          const tomaLocalidade = nfse.infNFSe.DPS.infDPS.toma?.end?.localidade;
          const tomaCMun =
            tomaLocalidade && "endNac" in tomaLocalidade ? tomaLocalidade.endNac.cMun : undefined;

          const [issuer, tomaMunicipality] = await Promise.all([
            getIssuerById(invoice.issuerId),
            tomaCMun ? getMunicipalityByIbge(tomaCMun) : Promise.resolve(null),
          ]);

          const pdfBuffer = await generateModernDanfse(nfse, {
            ambiente: invoice.environment,
            canceled: isCanceled,
            cancelReason: invoice.cancelReason ?? undefined,
            canceledAt: invoice.canceledAt ?? undefined,
            emitMunicipalRegistration: issuer?.municipalRegistration ?? undefined,
            tomadorMunicipalityLabel: tomaMunicipality
              ? `${tomaMunicipality.name} - ${tomaMunicipality.uf}`
              : undefined,
          });

          const danfseKey = await uploadNfseFile({
            companyId: invoice.companyId,
            serviceInvoiceId: invoice.id,
            kind: "danfse",
            filename: expectedSuffix,
            body: pdfBuffer,
            contentType: "application/pdf",
          });

          await updateServiceInvoice(invoice.id, { danfseKey });

          const filename = buildDanfseDownloadFilename({
            nfseNumber: nfse.infNFSe.nNFSe || invoice.dpsNumber,
            accessKey: invoice.accessKey ?? nfse.infNFSe.chaveAcesso,
          });

          return new NextResponse(new Uint8Array(pdfBuffer), {
            headers: {
              "Content-Type": "application/pdf",
              "Content-Disposition": `inline; filename="${filename}"`,
              "Cache-Control": "private, max-age=300",
            },
          });
        } catch (error) {
          console.error(
            `[danfse] Falha ao regenerar DANFSe da nota ${invoice.id}; usando arquivo salvo.`,
            error,
          );
        }
      }

      if (!invoice.danfseKey) {
        return errorResponse("Arquivo não disponível", 404);
      }

      const downloadUrl = await getNfseFileDownloadUrl(invoice.danfseKey);
      return NextResponse.redirect(downloadUrl);
    }

    const key = kind === "dps" ? invoice.dpsXmlKey : invoice.nfseXmlKey;

    if (!key) {
      return errorResponse("Arquivo não disponível", 404);
    }

    const downloadUrl = await getNfseFileDownloadUrl(key);
    return NextResponse.redirect(downloadUrl);
  } catch (error) {
    if (error instanceof ForbiddenError) {
      return errorResponse("Sem permissão", 403);
    }

    throw error;
  }
}
