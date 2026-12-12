import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { PublicProposalView } from "@/components/crm/public-proposal-view";
import { loadPublicProposalByToken } from "@/server/crm/proposals-service";

export const dynamic = "force-dynamic";

type PublicProposalPageProps = {
  params: Promise<{ token: string }>;
};

export async function generateMetadata({
  params,
}: PublicProposalPageProps): Promise<Metadata> {
  const { token } = await params;
  const loaded = await loadPublicProposalByToken(token, { recordView: false });

  return {
    title: loaded
      ? `${loaded.proposal.code} — ${loaded.company.name}`
      : "Proposta não encontrada",
    robots: {
      index: false,
      follow: false,
    },
  };
}

export default async function PublicProposalPage({ params }: PublicProposalPageProps) {
  const { token } = await params;
  const loaded = await loadPublicProposalByToken(token, { recordView: true });

  if (!loaded) {
    notFound();
  }

  return (
    <PublicProposalView
      token={token}
      company={{
        name: loaded.company.name,
        legalName: loaded.company.legalName,
        email: loaded.company.email,
        phone: loaded.company.phone,
        logoUrl: loaded.company.logoUrl,
      }}
      seller={{
        name: loaded.seller.name,
        email: loaded.seller.email,
      }}
      customerName={loaded.customer.tradeName || loaded.customer.name}
      proposal={{
        code: loaded.proposal.code,
        title: loaded.proposal.title,
        status: loaded.proposal.status,
        validUntil: loaded.proposal.validUntil
          ? new Intl.DateTimeFormat("pt-BR", { dateStyle: "short" }).format(
              new Date(loaded.proposal.validUntil),
            )
          : null,
        freightAmount: Number(loaded.proposal.freightAmount),
        totalOneTimeAmount: Number(loaded.proposal.totalOneTimeAmount),
        totalMrrAmount: Number(loaded.proposal.totalMrrAmount),
        discountAmount: Number(loaded.proposal.discountAmount),
        paymentMethod: loaded.proposal.paymentMethod,
        installmentsCount: loaded.proposal.installmentsCount,
        paymentTerms: loaded.proposal.paymentTerms,
        scopeSummary: loaded.proposal.scopeSummary,
        deliveryTerms: loaded.proposal.deliveryTerms,
        warrantyTerms: loaded.proposal.warrantyTerms,
        notes: loaded.proposal.notes,
        acceptedAt: loaded.proposal.acceptedAt ? loaded.proposal.acceptedAt.toISOString() : null,
        acceptedByName: loaded.proposal.acceptedByName,
        rejectionReason: loaded.proposal.rejectionReason,
      }}
      items={loaded.items.map((item) => ({
        id: item.id,
        billingKind: item.billingKind,
        sectionName: item.sectionName,
        description: item.description,
        detailedDescription: item.detailedDescription,
        unit: item.unit,
        quantity: Number(item.quantity),
        unitPrice: Number(item.unitPrice),
        discount: Number(item.discount),
        totalPrice: Number(item.totalPrice),
        billingCycle: item.billingCycle,
      }))}
      isExpired={loaded.isExpired}
    />
  );
}
