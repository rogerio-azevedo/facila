import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";

import { PublicSigningPortal } from "@/components/contracts/public-signing-portal";
import { loadPublicSigningSessionByToken } from "@/server/contracts/signature-engine-service";

export const dynamic = "force-dynamic";

type SignPageProps = {
  params: Promise<{ token: string }>;
};

export async function generateMetadata({ params }: SignPageProps): Promise<Metadata> {
  const { token } = await params;
  const session = await loadPublicSigningSessionByToken(token, { recordView: false });

  return {
    title: session
      ? `Assinar ${session.document.code} — ${session.company.name}`
      : "Documento não encontrado",
    robots: { index: false, follow: false },
  };
}

export default async function PublicSignDocumentPage({ params }: SignPageProps) {
  const [{ token }, hdrs] = await Promise.all([params, headers()]);
  const forwarded = hdrs.get("x-forwarded-for");
  const ipAddress = forwarded ? forwarded.split(",")[0]?.trim() ?? null : hdrs.get("x-real-ip");
  const userAgent = hdrs.get("user-agent")?.slice(0, 500) ?? null;

  const session = await loadPublicSigningSessionByToken(token, {
    recordView: true,
    ipAddress,
    userAgent,
  });

  if (!session) {
    notFound();
  }

  return <PublicSigningPortal token={token} session={session} />;
}
