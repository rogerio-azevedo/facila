import Link from "next/link";
import { FilePlus2Icon, FileTextIcon, ShieldCheckIcon } from "lucide-react";

import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  CONTRACT_DOCUMENT_KIND_LABELS,
  CONTRACT_DOCUMENT_STATUS_LABELS,
  type ContractDocumentStatus,
} from "@/schemas/contract-documents";
import { listClientsByIds } from "@/server/dal/clients";
import { listSignersByDocumentIdsInternal } from "@/server/dal/contract-document-signers";
import { listContractDocuments } from "@/server/dal/contract-documents";
import { can } from "@/server/policies";
import { requireCompanyPagePermission } from "@/server/policies/page-guard";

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

export default async function ContractDocumentsPage() {
  const ctx = await requireCompanyPagePermission("contract-documents:read");
  const docs = await listContractDocuments({ limit: 100 });
  const canManage = can(ctx, "contract-documents:manage");

  const clientIds = [
    ...new Set(docs.map((d) => d.clientId).filter((id): id is string => Boolean(id))),
  ];
  const [clients, allSigners] = await Promise.all([
    listClientsByIds(clientIds),
    listSignersByDocumentIdsInternal(
      ctx.companyId,
      docs.map((d) => d.id),
    ),
  ]);

  const clientById = new Map(clients.map((c) => [c.id, c.name] as const));
  const signersByDoc = new Map<string, { signed: number; total: number }>();
  for (const s of allSigners) {
    const entry = signersByDoc.get(s.documentId) ?? { signed: 0, total: 0 };
    entry.total += 1;
    if (s.status === "signed") entry.signed += 1;
    signersByDoc.set(s.documentId, entry);
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="Documentos & Assinaturas"
        description="Envelopes digitais, minutas geradas por modelo, PDFs externos e trilhas de auditoria."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" asChild>
              <Link href="/contracts/templates">Modelos</Link>
            </Button>
            <Button variant="outline" asChild>
              <Link href="/contracts">Contratos</Link>
            </Button>
            {canManage ? (
              <Button asChild>
                <Link href="/contracts/documents/new">
                  <FilePlus2Icon className="size-4" />
                  Novo documento
                </Link>
              </Button>
            ) : null}
          </div>
        }
      />

      <div className="rounded-lg border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="text-xs uppercase">Código</TableHead>
              <TableHead className="text-xs uppercase">Documento</TableHead>
              <TableHead className="text-xs uppercase">Cliente</TableHead>
              <TableHead className="text-xs uppercase">Tipo</TableHead>
              <TableHead className="text-xs uppercase">Assinaturas</TableHead>
              <TableHead className="text-xs uppercase">Status</TableHead>
              <TableHead className="text-right text-xs uppercase">Ações</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {docs.length === 0 ? (
              <TableRow>
                <TableCell colSpan={7} className="h-28 text-center text-muted-foreground">
                  <div className="flex flex-col items-center gap-2">
                    <FileTextIcon className="size-6 text-muted-foreground/60" />
                    <p>Nenhum documento contratual emitido ainda.</p>
                  </div>
                </TableCell>
              </TableRow>
            ) : (
              docs.map((doc) => {
                const counts = signersByDoc.get(doc.id) ?? { signed: 0, total: 0 };
                return (
                  <TableRow key={doc.id}>
                    <TableCell className="font-mono text-xs font-semibold text-navy">
                      {doc.code}
                    </TableCell>
                    <TableCell>
                      <div className="font-medium text-foreground">{doc.title}</div>
                      <div className="font-mono text-[11px] text-muted-foreground">
                        {doc.verificationCode}
                      </div>
                    </TableCell>
                    <TableCell className="text-sm">
                      {doc.clientId ? (clientById.get(doc.clientId) ?? "—") : "—"}
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {CONTRACT_DOCUMENT_KIND_LABELS[doc.kind]}
                    </TableCell>
                    <TableCell className="font-mono text-xs tabular-nums">
                      {counts.signed}/{counts.total}
                    </TableCell>
                    <TableCell>
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium ${STATUS_BADGE[doc.status]}`}
                      >
                        {doc.status === "signed" ? <ShieldCheckIcon className="size-3" /> : null}
                        {CONTRACT_DOCUMENT_STATUS_LABELS[doc.status]}
                      </span>
                    </TableCell>
                    <TableCell className="text-right">
                      <Button size="sm" asChild>
                        <Link href={`/contracts/documents/${doc.id}`}>Abrir</Link>
                      </Button>
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
