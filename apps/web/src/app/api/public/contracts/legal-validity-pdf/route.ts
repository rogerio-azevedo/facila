import { NextResponse } from "next/server";

import { generateLegalValidityGuidePdf } from "@/server/contracts/legal-validity-pdf";
import { getPlatformCertificateStatus } from "@/server/contracts/pades-signer";
import { getTsaConfigurationStatus } from "@/server/contracts/tsa-rfc3161";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const forceDownload = url.searchParams.get("download") === "1";

  const appUrl =
    process.env.NEXT_PUBLIC_APP_URL?.trim() || `${url.protocol}//${url.host}`;
  const platformCert = getPlatformCertificateStatus();
  const tsa = getTsaConfigurationStatus();

  const pdfBuffer = await generateLegalValidityGuidePdf({
    appUrl,
    platformCertificateCn: platformCert.valid ? platformCert.subjectCn : null,
    tsaProviderLabel: tsa.configured ? tsa.providerLabel : null,
  });

  return new NextResponse(new Uint8Array(pdfBuffer), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `${forceDownload ? "attachment" : "inline"}; filename="Declaracao-Validade-Juridica-Facila-ERP.pdf"`,
      "Cache-Control": "public, max-age=3600",
    },
  });
}
