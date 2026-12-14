import "server-only";

import {
  getPlatformCertificateStatus,
  resolveAndSealContractPdfWithPades,
} from "@/server/contracts/pades-signer";
import {
  getTsaConfigurationStatus,
  requestRfc3161TimestampForBuffer,
} from "@/server/contracts/tsa-rfc3161";

export type SignatureProviderId =
  | "native_facila"
  | "clicksign"
  | "zapsign"
  | "govbr";

export type SignatureProviderCapabilitySummary = {
  id: SignatureProviderId;
  displayName: string;
  description: string;
  active: boolean;
  configured: boolean;
  supportsPades: boolean;
  supportsRfc3161: boolean;
  supportsKycSelfie: boolean;
  statusNote: string;
};

export type FinalSealResult = {
  pdfBuffer: Buffer;
  pades:
    | {
        sealed: true;
        signerCn: string;
        source: "platform_a1" | "issuer_a1";
        sealedAt: Date;
      }
    | { sealed: false; reason: string };
  tsa:
    | {
        stamped: true;
        provider: string;
        stampedAt: Date;
        tokenDerBase64: string;
      }
    | { stamped: false; reason: string };
};

export interface SignatureProvider {
  readonly id: SignatureProviderId;
  readonly displayName: string;
  sealCompletedDocument(params: {
    companyId: string;
    pdfBuffer: Buffer;
    documentCode: string;
    verificationCode: string;
    location?: string | null;
  }): Promise<FinalSealResult>;
}

/**
 * Provedor nativo padrão do Fácila ERP:
 * Assinatura Eletrônica Avançada (OTP + Hash Chain + KYC opcional) +
 * Selagem PAdES ICP-Brasil A1 (Emissor ou Plataforma) + Carimbo do Tempo RFC 3161 (ACT).
 */
export class NativeFacilaSignatureProvider implements SignatureProvider {
  readonly id = "native_facila" as const;
  readonly displayName = "Motor Nativo Fácila (Avançada + PAdES + RFC 3161)";

  async sealCompletedDocument(params: {
    companyId: string;
    pdfBuffer: Buffer;
    documentCode: string;
    verificationCode: string;
    location?: string | null;
  }): Promise<FinalSealResult> {
    const padesRes = await resolveAndSealContractPdfWithPades(params);
    const finalPdfBuffer = padesRes.pdfBuffer;

    // Aplica Carimbo do Tempo RFC 3161 sobre o PDF final (já selado com PAdES quando aplicável)
    const tsaRes = await requestRfc3161TimestampForBuffer(finalPdfBuffer);

    return {
      pdfBuffer: finalPdfBuffer,
      pades: padesRes.sealed
        ? {
            sealed: true,
            signerCn: padesRes.signerCn,
            source: padesRes.source,
            sealedAt: padesRes.sealedAt,
          }
        : { sealed: false, reason: padesRes.reason },
      tsa: tsaRes.stamped
        ? {
            stamped: true,
            provider: tsaRes.provider,
            stampedAt: tsaRes.stampedAt,
            tokenDerBase64: tsaRes.tokenDerBase64,
          }
        : { stamped: false, reason: tsaRes.reason },
    };
  }
}

const nativeProvider = new NativeFacilaSignatureProvider();

export function getActiveSignatureProvider(): SignatureProvider {
  return nativeProvider;
}

export function listSignatureProvidersStatus(): SignatureProviderCapabilitySummary[] {
  const platformCert = getPlatformCertificateStatus();
  const tsa = getTsaConfigurationStatus();

  return [
    {
      id: "native_facila",
      displayName: "Motor Nativo Fácila ERP",
      description:
        "Assinatura Eletrônica Avançada whitelabel (custo R$ 0/envelope), OTP, KYC Selfie+RG/CNH, Hash Chain, Selo PAdES ICP-Brasil A1 e Carimbo do Tempo RFC 3161.",
      active: true,
      configured: true,
      supportsPades: true,
      supportsRfc3161: true,
      supportsKycSelfie: true,
      statusNote: [
        platformCert.valid ? "A1 Plataforma ativo" : "A1 Emissor ou Plataforma opcional",
        tsa.configured ? `TSA ${tsa.providerLabel} ativa` : "TSA RFC 3161 opcional",
      ].join(" · "),
    },
    {
      id: "clicksign",
      displayName: "Clicksign (Conector Externo)",
      description: "Integração opcional via API para contratos que exijam provedor externo específico.",
      active: false,
      configured: Boolean(process.env.CLICKSIGN_API_TOKEN?.trim()),
      supportsPades: true,
      supportsRfc3161: true,
      supportsKycSelfie: true,
      statusNote: "Arquitetura plugável pronta (ativação sob demanda corporativa).",
    },
    {
      id: "zapsign",
      displayName: "ZapSign (Conector Externo)",
      description: "Integração opcional via API + WhatsApp de terceiros.",
      active: false,
      configured: Boolean(process.env.ZAPSIGN_API_TOKEN?.trim()),
      supportsPades: true,
      supportsRfc3161: true,
      supportsKycSelfie: true,
      statusNote: "Arquitetura plugável pronta (ativação sob demanda corporativa).",
    },
    {
      id: "govbr",
      displayName: "GOV.BR Assinatura (Conector Externo)",
      description: "Validação com conta Gov.br Prata/Ouro para atos específicos.",
      active: false,
      configured: false,
      supportsPades: true,
      supportsRfc3161: true,
      supportsKycSelfie: false,
      statusNote: "Requer credenciamento institucional no portal gov.br.",
    },
  ];
}
