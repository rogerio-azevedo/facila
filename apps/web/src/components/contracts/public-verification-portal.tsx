"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  AlertTriangleIcon,
  CheckCircle2Icon,
  ClockIcon,
  FileDownIcon,
  FileSearchIcon,
  SearchIcon,
  ShieldCheckIcon,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  CONTRACT_DOCUMENT_STATUS_LABELS,
  type ContractDocumentStatus,
} from "@/schemas/contract-documents";
import {
  CONTRACT_SIGNER_STATUS_LABELS,
  type ContractSignerStatus,
} from "@/schemas/contract-document-signers";

export type PublicVerificationData = {
  verificationCode: string;
  code: string;
  title: string;
  status: ContractDocumentStatus;
  signatureLevel: string;
  companyName: string;
  companyDocument: string | null;
  originalSha256: string | null;
  signedSha256: string | null;
  padesSealed: boolean;
  padesSignerCn: string | null;
  tsaProvider?: string | null;
  tsaTimestampedAt?: string | null;
  hasTsaToken?: boolean;
  sentAt: string | null;
  completedAt: string | null;
  chainValid: boolean;
  eventsCount: number;
  signers: Array<{
    name: string;
    roleLabel: string;
    maskedCpf: string;
    maskedEmail: string;
    status: ContractSignerStatus;
    signedAt: string | null;
    authMethod: string;
    hasKycEvidence?: boolean;
  }>;
};

async function computeFileSha256Hex(file: File): Promise<string> {
  const buf = await file.arrayBuffer();
  const digest = await window.crypto.subtle.digest("SHA-256", buf);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function fmtDateTime(iso: string | null): string {
  if (!iso) return "—";
  return new Intl.DateTimeFormat("pt-BR", {
    dateStyle: "short",
    timeStyle: "medium",
  }).format(new Date(iso));
}

export function PublicVerificationPortal({
  initialCode,
  data,
  notFoundCode,
}: {
  initialCode?: string;
  data?: PublicVerificationData | null;
  notFoundCode?: boolean;
}) {
  const router = useRouter();
  const [searchCode, setSearchCode] = useState(initialCode ?? "");
  const [fileVerdict, setFileVerdict] = useState<{
    status: "match_signed" | "match_original" | "mismatch";
    fileName: string;
    computedHash: string;
  } | null>(null);

  function handleLookup(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = searchCode.trim().toUpperCase();
    if (!cleaned) return;
    router.push(`/verificar/${encodeURIComponent(cleaned)}`);
  }

  async function handleFileCheck(file: File) {
    if (!data) return;
    const computedHash = await computeFileSha256Hex(file);
    if (data.signedSha256 && computedHash === data.signedSha256) {
      setFileVerdict({ status: "match_signed", fileName: file.name, computedHash });
    } else if (data.originalSha256 && computedHash === data.originalSha256) {
      setFileVerdict({ status: "match_original", fileName: file.name, computedHash });
    } else {
      setFileVerdict({ status: "mismatch", fileName: file.name, computedHash });
    }
  }

  return (
    <div className="min-h-screen bg-background px-4 py-8">
      <div className="mx-auto max-w-3xl space-y-5">
        <header className="rounded-xl bg-navy p-6 text-primary-foreground shadow-sm">
          <p className="flex items-center gap-1.5 text-xs uppercase tracking-wider text-sky">
            <ShieldCheckIcon className="size-4" />
            Validador Público de Autenticidade · Fácila ERP
          </p>
          <h1 className="mt-1 text-2xl font-bold">Verificar Documento Assinado</h1>
          <p className="mt-1 text-xs text-primary-foreground/80">
            Consulte a integridade criptográfica (SHA-256), a trilha de auditoria encadeada e as
            assinaturas eletrônicas registradas na plataforma.
          </p>

          <form onSubmit={handleLookup} className="mt-4 flex flex-wrap gap-2">
            <Input
              value={searchCode}
              onChange={(e) => setSearchCode(e.target.value.toUpperCase())}
              placeholder="Digite o código (ex.: FCL-9X4K-2M8P-7Q1R)"
              className="min-w-[240px] flex-1 bg-card font-mono text-foreground"
            />
            <Button type="submit" className="bg-primary text-primary-foreground">
              <SearchIcon className="size-4" />
              Verificar
            </Button>
          </form>
        </header>

        {notFoundCode ? (
          <Card className="border-destructive/40">
            <CardContent className="flex items-center gap-3 p-5 text-sm text-destructive">
              <AlertTriangleIcon className="size-5 shrink-0" />
              Nenhum documento foi encontrado para o código{" "}
              <strong className="font-mono">{initialCode}</strong>. Confira se foi digitado
              corretamente.
            </CardContent>
          </Card>
        ) : null}

        {data ? (
          <>
            <Card className={data.status === "signed" && data.chainValid ? "border-success/50" : ""}>
              <CardHeader className="pb-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    {data.status === "signed" && data.chainValid ? (
                      <CheckCircle2Icon className="size-6 text-success" />
                    ) : (
                      <AlertTriangleIcon className="size-6 text-warning" />
                    )}
                    <div>
                      <CardTitle className="text-lg text-navy">{data.title}</CardTitle>
                      <p className="text-xs text-muted-foreground">
                        {data.code} · Emissor: <strong className="text-foreground">{data.companyName}</strong>
                      </p>
                    </div>
                  </div>
                  <span
                    className={
                      data.status === "signed"
                        ? "rounded-full bg-success-soft px-3 py-1 text-xs font-semibold text-success"
                        : "rounded-full bg-warning-soft px-3 py-1 text-xs font-semibold text-warning"
                    }
                  >
                    {CONTRACT_DOCUMENT_STATUS_LABELS[data.status]}
                  </span>
                </div>
              </CardHeader>
              <CardContent className="space-y-4 text-xs">
                <div className="grid gap-3 rounded-lg border bg-muted/25 p-4 sm:grid-cols-2">
                  <div>
                    <p className="text-muted-foreground">Código de verificação</p>
                    <p className="font-mono font-semibold text-navy">{data.verificationCode}</p>
                  </div>
                  <div>
                    <p className="text-muted-foreground">Integridade da Trilha de Auditoria</p>
                    <p className={data.chainValid ? "font-semibold text-success" : "font-semibold text-destructive"}>
                      {data.chainValid
                        ? `Íntegra (${data.eventsCount} eventos encadeados SHA-256)`
                        : "Inconsistência detectada"}
                    </p>
                  </div>
                  <div>
                    <p className="text-muted-foreground">Enviado em</p>
                    <p className="font-medium text-foreground">{fmtDateTime(data.sentAt)}</p>
                  </div>
                  <div>
                    <p className="text-muted-foreground">Concluído em</p>
                    <p className="font-medium text-foreground">{fmtDateTime(data.completedAt)}</p>
                  </div>
                  {data.padesSealed ? (
                    <div className="sm:col-span-2 rounded-md border border-success/35 bg-success-soft px-3 py-2">
                      <p className="font-semibold text-success">
                        ✓ Selo Criptográfico PAdES (ICP-Brasil A1) Aplicado
                      </p>
                      <p className="text-[11px] text-foreground">
                        Certificado: <span className="font-mono">{data.padesSignerCn || "A1 ICP-Brasil"}</span> ·
                        Verificável também no Adobe Acrobat Reader e no Validador ITI (validar.iti.gov.br).
                      </p>
                    </div>
                  ) : null}
                  {data.hasTsaToken ? (
                    <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-2 rounded-md border border-primary/35 bg-sky/20 px-3 py-2">
                      <div>
                        <p className="flex items-center gap-1.5 font-semibold text-navy">
                          <ClockIcon className="size-3.5 text-primary" />
                          ✓ Carimbo do Tempo Oficial (RFC 3161)
                        </p>
                        <p className="text-[11px] text-muted-foreground">
                          ACT: <strong className="text-foreground">{data.tsaProvider || "ACT RFC 3161"}</strong> ·
                          Registrado em {fmtDateTime(data.tsaTimestampedAt ?? null)} · Prova irrefutável de
                          anterioridade verificável offline via OpenSSL/ITI.
                        </p>
                      </div>
                      <Button size="sm" variant="outline" className="h-7 bg-card text-xs" asChild>
                        <a
                          href={`/api/public/contracts/verify/${encodeURIComponent(data.verificationCode)}/tsa-token`}
                          download
                        >
                          <FileDownIcon className="size-3.5 text-primary" />
                          Baixar Token .tsr
                        </a>
                      </Button>
                    </div>
                  ) : null}
                  {data.originalSha256 ? (
                    <div className="sm:col-span-2">
                      <p className="text-muted-foreground">SHA-256 do documento original</p>
                      <p className="break-all font-mono text-[11px] text-foreground">
                        {data.originalSha256}
                      </p>
                    </div>
                  ) : null}
                  {data.signedSha256 ? (
                    <div className="sm:col-span-2">
                      <p className="text-muted-foreground">
                        SHA-256 do PDF final (com Certificado de Assinaturas)
                      </p>
                      <p className="break-all font-mono text-[11px] text-success">
                        {data.signedSha256}
                      </p>
                    </div>
                  ) : null}
                </div>

                {/* Verificação local do arquivo PDF */}
                <div className="space-y-3 rounded-lg border border-primary/25 bg-sky/15 p-4">
                  <div className="flex items-start gap-2.5">
                    <FileSearchIcon className="mt-0.5 size-5 shrink-0 text-primary" />
                    <div>
                      <p className="font-semibold text-navy">
                        Conferir integridade do seu arquivo PDF (100% privado no navegador)
                      </p>
                      <p className="text-muted-foreground">
                        Selecione o arquivo PDF recebido para calcular o SHA-256 localmente e
                        confirmar que nenhum caractere foi alterado. O arquivo não é enviado a
                        nenhum servidor.
                      </p>
                    </div>
                  </div>
                  <Input
                    type="file"
                    accept="application/pdf,.pdf"
                    className="bg-card"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handleFileCheck(f);
                    }}
                  />

                  {fileVerdict ? (
                    <div
                      className={
                        fileVerdict.status === "mismatch"
                          ? "rounded-md border border-destructive/40 bg-destructive/10 p-3 text-destructive"
                          : "rounded-md border border-success/40 bg-success-soft p-3 text-success"
                      }
                    >
                      <p className="font-semibold">
                        {fileVerdict.status === "match_signed"
                          ? `✓ AUTÊNTICO: "${fileVerdict.fileName}" corresponde exatamente ao PDF final assinado!`
                          : fileVerdict.status === "match_original"
                            ? `✓ AUTÊNTICO: "${fileVerdict.fileName}" corresponde exatamente ao PDF original congelado antes das assinaturas.`
                            : `✗ DIVERGENTE: O hash de "${fileVerdict.fileName}" não corresponde ao arquivo oficial registrado.`}
                      </p>
                      <p className="mt-1 break-all font-mono text-[10px]">
                        SHA-256 calculado: {fileVerdict.computedHash}
                      </p>
                    </div>
                  ) : null}
                </div>

                {/* Signatários (LGPD mascarado) */}
                <div className="space-y-2">
                  <p className="font-semibold uppercase tracking-wide text-navy">
                    Signatários Registrados (dados mascarados conforme LGPD)
                  </p>
                  <div className="divide-y rounded-lg border">
                    {data.signers.map((s, idx) => (
                      <div
                        key={`${s.name}-${idx}`}
                        className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5"
                      >
                        <div>
                          <p className="font-semibold text-foreground">
                            {s.name}{" "}
                            <span className="font-normal text-muted-foreground">
                              ({s.roleLabel})
                            </span>
                          </p>
                          <p className="text-[11px] text-muted-foreground">
                            CPF: {s.maskedCpf} · E-mail: {s.maskedEmail}
                            {s.signedAt ? ` · Assinado em ${fmtDateTime(s.signedAt)}` : ""}
                            {s.hasKycEvidence ? " · Selfie + RG/CNH (AES-256-GCM)" : ""}
                          </p>
                        </div>
                        <span
                          className={
                            s.status === "signed"
                              ? "rounded-full bg-success-soft px-2.5 py-0.5 text-[11px] font-semibold text-success"
                              : "rounded-full bg-muted px-2.5 py-0.5 text-[11px] text-muted-foreground"
                          }
                        >
                          {CONTRACT_SIGNER_STATUS_LABELS[s.status]}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </CardContent>
            </Card>
          </>
        ) : null}

        <div className="space-y-1 text-center text-[11px] text-muted-foreground">
          <p>
            Conformidade legal: MP nº 2.200-2/2001 (art. 10, § 2º) · Lei nº 14.063/2020 · Lei nº
            14.620/2023 (art. 784, § 4º do CPC).
          </p>
          <p>
            <Link
              href="/verificar/validade-juridica"
              className="font-medium text-primary underline-offset-2 hover:underline"
            >
              Ler Declaração Completa de Validade Jurídica
            </Link>
            {" · "}
            <a
              href="/api/public/contracts/legal-validity-pdf?download=1"
              download
              className="font-medium text-primary underline-offset-2 hover:underline"
            >
              Baixar PDF Oficial
            </a>
          </p>
        </div>
      </div>
    </div>
  );
}
