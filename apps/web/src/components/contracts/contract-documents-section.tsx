import Link from "next/link";
import {
  FileDownIcon,
  FilePlus2Icon,
  FileTextIcon,
  FileUpIcon,
  ShieldCheckIcon,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  CONTRACT_DOCUMENT_KIND_LABELS,
  CONTRACT_DOCUMENT_STATUS_LABELS,
  type ContractDocumentKind,
  type ContractDocumentStatus,
} from "@/schemas/contract-documents";

type ContractDocumentSummary = {
  id: string;
  code: string;
  title: string;
  kind: ContractDocumentKind;
  status: ContractDocumentStatus;
  signedCount: number;
  totalSigners: number;
  verificationCode: string;
  createdAt: Date;
};

const STATUS_BADGE: Record<ContractDocumentStatus, string> = {
  draft: "bg-muted text-muted-foreground",
  in_review: "bg-sky text-navy",
  pending_signature: "bg-warning-soft text-warning",
  partially_signed: "bg-sky text-navy",
  signed: "bg-success-soft text-success",
  rejected: "bg-destructive/10 text-destructive",
  expired: "bg-muted text-muted-foreground",
  canceled: "bg-destructive/10 text-destructive",
};

export function ContractDocumentsSection({
  contractId,
  clientId,
  contractName,
  documents,
}: {
  contractId: string;
  clientId: string;
  contractName: string;
  documents: ContractDocumentSummary[];
}) {
  const baseNewUrl = `/contracts/documents/new?contractId=${encodeURIComponent(contractId)}&clientId=${encodeURIComponent(clientId)}`;

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 pb-3">
        <div>
          <CardTitle className="flex items-center gap-2 text-base text-navy">
            <ShieldCheckIcon className="size-4 text-primary" />
            Documentos &amp; Assinatura Digital ({documents.length})
          </CardTitle>
          <p className="text-xs text-muted-foreground">
            Gere contratos, termos de comodato, aditivos ou distratos a partir dos modelos do
            sistema ou suba um PDF pronto para coleta de assinatura eletrônica.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <Button size="sm" asChild>
            <Link href={`${baseNewUrl}&kind=main&title=${encodeURIComponent(contractName)}`}>
              <FilePlus2Icon className="size-3.5" />
              Gerar Contrato
            </Link>
          </Button>
          <Button size="sm" variant="outline" asChild>
            <Link
              href={`${baseNewUrl}&kind=comodato&title=${encodeURIComponent(`Termo de Comodato — ${contractName}`)}`}
            >
              Comodato
            </Link>
          </Button>
          <Button size="sm" variant="outline" asChild>
            <Link
              href={`${baseNewUrl}&kind=addendum&title=${encodeURIComponent(`Termo Aditivo — ${contractName}`)}`}
            >
              Aditivo
            </Link>
          </Button>
          <Button size="sm" variant="outline" asChild>
            <Link href={`${baseNewUrl}&sourceMode=external_pdf`}>
              <FileUpIcon className="size-3.5" />
              Subir PDF
            </Link>
          </Button>
        </div>
      </CardHeader>

      <CardContent>
        {documents.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 rounded-lg border border-dashed bg-muted/20 px-4 py-7 text-center">
            <FileTextIcon className="size-7 text-muted-foreground/60" />
            <p className="text-sm font-medium text-foreground">
              Nenhum documento digital emitido para este contrato ainda
            </p>
            <p className="max-w-md text-xs text-muted-foreground">
              Clique em &ldquo;Gerar Contrato&rdquo; para preencher automaticamente um modelo com os
              dados deste cliente, valores, equipamentos e planos preventivos.
            </p>
          </div>
        ) : (
          <div className="divide-y rounded-lg border">
            {documents.map((doc) => (
              <div
                key={doc.id}
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-semibold text-navy">{doc.code}</span>
                    <span className="truncate font-medium text-foreground">{doc.title}</span>
                    <span
                      className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium ${STATUS_BADGE[doc.status]}`}
                    >
                      {CONTRACT_DOCUMENT_STATUS_LABELS[doc.status]}
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {CONTRACT_DOCUMENT_KIND_LABELS[doc.kind]} · Assinaturas:{" "}
                    <strong className="font-mono text-foreground">
                      {doc.signedCount}/{doc.totalSigners}
                    </strong>{" "}
                    · Cód. {doc.verificationCode}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <Button size="sm" variant="outline" asChild>
                    <a
                      href={`/api/contracts/documents/${doc.id}/pdf`}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <FileDownIcon className="size-3.5" />
                      PDF
                    </a>
                  </Button>
                  <Button size="sm" asChild>
                    <Link href={`/contracts/documents/${doc.id}`}>Gerenciar</Link>
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
