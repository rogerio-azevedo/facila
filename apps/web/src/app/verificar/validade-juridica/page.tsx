import type { Metadata } from "next";
import Link from "next/link";
import {
  CheckCircle2Icon,
  FileDownIcon,
  HelpCircleIcon,
  LockIcon,
  ScaleIcon,
  SearchCheckIcon,
  ShieldCheckIcon,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  INDEPENDENT_AUDIT_STEPS,
  LEGAL_FAQ,
  LEGAL_PILLARS,
  LEGAL_TRANSPARENCY_NOTE,
  LEGAL_VALIDITY_DOCUMENT_META,
  TECHNICAL_SAFEGUARDS,
} from "@/lib/contract-legal-validity";
import { getPlatformCertificateStatus } from "@/server/contracts/pades-signer";
import { getTsaConfigurationStatus } from "@/server/contracts/tsa-rfc3161";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Validade Jurídica da Assinatura Eletrônica — Fácila ERP",
  description:
    "Base legal brasileira (MP 2.200-2/2001, Lei 14.063/2020 e Lei 14.620/2023) e arquitetura criptográfica da Assinatura Eletrônica Avançada do Fácila ERP.",
};

export default function LegalValidityGuidePage() {
  const platformCert = getPlatformCertificateStatus();
  const tsa = getTsaConfigurationStatus();

  return (
    <div className="min-h-screen bg-background px-4 py-8">
      <div className="mx-auto max-w-4xl space-y-6">
        {/* Cabeçalho institucional */}
        <header className="rounded-xl bg-navy p-6 text-primary-foreground shadow-sm sm:p-8">
          <p className="flex items-center gap-1.5 text-xs uppercase tracking-wider text-sky">
            <ScaleIcon className="size-4" />
            Documentação Técnico-Jurídica Oficial · Fácila ERP
          </p>
          <h1 className="mt-2 text-2xl font-bold sm:text-3xl">
            {LEGAL_VALIDITY_DOCUMENT_META.title}
          </h1>
          <p className="mt-2 text-sm text-primary-foreground/85">
            {LEGAL_VALIDITY_DOCUMENT_META.intro}
          </p>

          <div className="mt-5 flex flex-wrap gap-2.5">
            <Button
              size="sm"
              className="bg-primary text-primary-foreground hover:bg-primary/90"
              asChild
            >
              <a href="/api/public/contracts/legal-validity-pdf?download=1" download>
                <FileDownIcon className="size-4" />
                Baixar Declaração Oficial em PDF
              </a>
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="border-primary-foreground/30 bg-transparent text-primary-foreground hover:bg-primary-foreground/10 hover:text-primary-foreground"
              asChild
            >
              <Link href="/verificar">
                <SearchCheckIcon className="size-4" />
                Validar um Documento Assinado
              </Link>
            </Button>
          </div>
        </header>

        {/* Selos adicionais ativos no ambiente */}
        {platformCert.valid || tsa.configured ? (
          <Card className="border-success/40 bg-success-soft">
            <CardContent className="space-y-1.5 p-4 text-xs text-success">
              <p className="flex items-center gap-1.5 font-semibold uppercase tracking-wide">
                <CheckCircle2Icon className="size-4" />
                Camadas Criptográficas Institucionais Ativas nesta Plataforma
              </p>
              {platformCert.valid ? (
                <p className="text-foreground">
                  • <strong>Selo Criptográfico PAdES (ICP-Brasil A1):</strong>{" "}
                  <span className="font-mono">{platformCert.subjectCn}</span> — verificável no
                  Adobe Acrobat Reader e no Validador Oficial do ITI (validar.iti.gov.br).
                </p>
              ) : null}
              {tsa.configured ? (
                <p className="text-foreground">
                  • <strong>Carimbo do Tempo Oficial RFC 3161 (ACT):</strong> {tsa.providerLabel} —
                  prova temporal independente com token binário <code className="font-mono">.tsr</code>.
                </p>
              ) : null}
            </CardContent>
          </Card>
        ) : null}

        {/* 1. Base Legal */}
        <section className="space-y-3">
          <div className="flex items-center gap-2">
            <ScaleIcon className="size-5 text-primary" />
            <h2 className="text-lg font-bold text-navy">1. Fundamentação Legal no Brasil</h2>
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            {LEGAL_PILLARS.map((pillar) => (
              <Card key={pillar.code} className="border-l-4 border-l-primary">
                <CardHeader className="pb-2">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-primary">
                    {pillar.law}
                  </p>
                  <CardTitle className="text-base text-navy">{pillar.title}</CardTitle>
                </CardHeader>
                <CardContent className="space-y-2.5 text-xs leading-relaxed">
                  <p className="text-foreground">{pillar.summary}</p>
                  <div className="rounded-md bg-muted/40 p-2.5 text-muted-foreground">
                    <strong className="text-navy">Como o Fácila atende:</strong>{" "}
                    {pillar.howFacilaComplies}
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        </section>

        {/* 2. Salvaguardas Técnicas */}
        <section className="space-y-3">
          <div className="flex items-center gap-2">
            <LockIcon className="size-5 text-primary" />
            <h2 className="text-lg font-bold text-navy">
              2. Arquitetura Técnica de Prova e Integridade
            </h2>
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            {TECHNICAL_SAFEGUARDS.map((item) => (
              <Card key={item.title}>
                <CardHeader className="pb-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <CardTitle className="text-sm text-navy">{item.title}</CardTitle>
                    <span className="rounded-full bg-sky px-2 py-0.5 text-[10px] font-semibold text-navy">
                      {item.badge}
                    </span>
                  </div>
                </CardHeader>
                <CardContent className="text-xs leading-relaxed text-muted-foreground">
                  {item.description}
                </CardContent>
              </Card>
            ))}
          </div>
        </section>

        {/* 3. Auditoria Independente */}
        <section className="space-y-3">
          <div className="flex items-center gap-2">
            <ShieldCheckIcon className="size-5 text-primary" />
            <h2 className="text-lg font-bold text-navy">
              3. Como Auditar um Documento de Forma Independente
            </h2>
          </div>

          <Card>
            <CardContent className="divide-y p-0">
              {INDEPENDENT_AUDIT_STEPS.map((step) => (
                <div key={step.step} className="flex items-start gap-3.5 p-4">
                  <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-navy text-xs font-bold text-primary-foreground">
                    {step.step}
                  </span>
                  <div className="space-y-1 text-xs">
                    <p className="font-semibold text-navy">{step.title}</p>
                    <p className="leading-relaxed text-muted-foreground">{step.description}</p>
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>
        </section>

        {/* 4. FAQ */}
        <section className="space-y-3">
          <div className="flex items-center gap-2">
            <HelpCircleIcon className="size-5 text-primary" />
            <h2 className="text-lg font-bold text-navy">
              4. Perguntas Frequentes de Clientes e Departamentos Jurídicos
            </h2>
          </div>

          <div className="space-y-2.5">
            {LEGAL_FAQ.map((faq) => (
              <Card key={faq.question}>
                <CardContent className="space-y-1.5 p-4 text-xs">
                  <p className="font-semibold text-navy">{faq.question}</p>
                  <p className="leading-relaxed text-muted-foreground">{faq.answer}</p>
                </CardContent>
              </Card>
            ))}
          </div>
        </section>

        {/* Nota de transparência + CTA final */}
        <Card className="bg-muted/30">
          <CardContent className="space-y-3 p-4 text-xs text-muted-foreground">
            <p className="leading-relaxed">{LEGAL_TRANSPARENCY_NOTE}</p>
            <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3">
              <span className="text-[11px]">
                {LEGAL_VALIDITY_DOCUMENT_META.classification} ·{" "}
                {LEGAL_VALIDITY_DOCUMENT_META.version}
              </span>
              <Button size="sm" variant="outline" asChild>
                <a href="/api/public/contracts/legal-validity-pdf?download=1" download>
                  <FileDownIcon className="size-3.5 text-primary" />
                  Baixar versão em PDF
                </a>
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
