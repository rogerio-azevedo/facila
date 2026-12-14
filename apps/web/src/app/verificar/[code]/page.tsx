import type { Metadata } from "next";

import { PublicVerificationPortal } from "@/components/contracts/public-verification-portal";
import { loadPublicVerificationByCode } from "@/server/contracts/signature-engine-service";

export const dynamic = "force-dynamic";

type VerifyCodePageProps = {
  params: Promise<{ code: string }>;
};

export async function generateMetadata({ params }: VerifyCodePageProps): Promise<Metadata> {
  const { code } = await params;
  return {
    title: `Verificação ${code.toUpperCase()} — Fácila ERP`,
    robots: { index: false, follow: false },
  };
}

export default async function VerifyCodePage({ params }: VerifyCodePageProps) {
  const { code } = await params;
  const normalized = decodeURIComponent(code).trim().toUpperCase();
  const data = await loadPublicVerificationByCode(normalized);

  return (
    <PublicVerificationPortal
      initialCode={normalized}
      data={data}
      notFoundCode={!data}
    />
  );
}
