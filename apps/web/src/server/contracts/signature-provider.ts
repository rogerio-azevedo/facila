import "server-only";

import { resolveAndSealContractPdfWithPades } from "@/server/contracts/pades-signer";
import { requestRfc3161TimestampForBuffer } from "@/server/contracts/tsa-rfc3161";

export type SignatureProviderId = "native_facila";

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
 * Provedor nativo do Fácila ERP:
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
