import type { Metadata } from "next";

import { PublicVerificationPortal } from "@/components/contracts/public-verification-portal";

export const metadata: Metadata = {
  title: "Verificar Autenticidade de Documento — Fácila ERP",
  robots: { index: false, follow: false },
};

export default function VerifyIndexPage() {
  return <PublicVerificationPortal />;
}
