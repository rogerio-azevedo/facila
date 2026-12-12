"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import {
  CheckCircle2Icon,
  CheckIcon,
  CopyIcon,
  CopyPlusIcon,
  ExternalLinkIcon,
  EyeIcon,
  FileSpreadsheetIcon,
  MailIcon,
  PencilIcon,
  PlusIcon,
  SearchIcon,
} from "lucide-react";

import { duplicateCrmProposalRevisionAction } from "@/actions/crm-proposals";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { CRM_PROPOSAL_STATUS_LABELS } from "@/lib/crm-helpers";
import { formatCurrency } from "@/lib/format-currency";

export type ProposalListRowDto = {
  id: string;
  code: string;
  title: string;
  status: string;
  rawStatus: string;
  versionNumber: number;
  publicToken: string;
  opportunityId: string;
  opportunityTitle: string;
  opportunityStatus: "open" | "won" | "lost";
  accountId: string;
  customerName: string;
  ownerUserId: string | null;
  ownerName: string | null;
  totalOneTimeAmount: number;
  totalMrrAmount: number;
  validUntil: string | null;
  viewCount: number;
  lastViewedAt: string | null;
  sentAt: string | null;
  acceptedAt: string | null;
  acceptedByName: string | null;
  rejectionReason: string | null;
  sentCommsCount: number;
  createdAt: string;
};

type ProposalsListClientProps = {
  proposals: ProposalListRowDto[];
  owners: Array<{ userId: string; name: string }>;
  canManageTeam: boolean;
};

const STATUS_BADGE_CLASSES: Record<string, string> = {
  draft: "bg-muted text-muted-foreground",
  sent: "bg-accent text-primary",
  viewed: "bg-sky/50 text-navy",
  accepted: "bg-success-soft text-success",
  rejected: "bg-destructive/10 text-destructive",
  expired: "bg-warning-soft text-warning",
  superseded: "bg-muted/70 text-muted-foreground line-through",
};

function formatYmdBr(ymd: string | null): string {
  if (!ymd) return "—";
  const [y, m, d] = ymd.split("-");
  return y && m && d ? `${d}/${m}/${y}` : ymd;
}

export function ProposalsListClient({
  proposals,
  owners,
  canManageTeam,
}: ProposalsListClientProps) {
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("active");
  const [ownerFilter, setOwnerFilter] = useState<string>("all");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [feedbackError, setFeedbackError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const kpis = useMemo(() => {
    const active = proposals.filter((p) => p.status !== "superseded");
    const openPipeline = active.filter(
      (p) => p.status === "draft" || p.status === "sent" || p.status === "viewed",
    );
    const viewedHot = active.filter((p) => p.status === "viewed");
    const accepted = active.filter((p) => p.status === "accepted");
    const decided = active.filter(
      (p) => p.status === "accepted" || p.status === "rejected" || p.status === "expired",
    );
    const openOneTime = openPipeline.reduce((acc, p) => acc + p.totalOneTimeAmount, 0);
    const openMrr = openPipeline.reduce((acc, p) => acc + p.totalMrrAmount, 0);
    const acceptedOneTime = accepted.reduce((acc, p) => acc + p.totalOneTimeAmount, 0);
    const acceptedMrr = accepted.reduce((acc, p) => acc + p.totalMrrAmount, 0);
    const acceptanceRate =
      decided.length > 0 ? Math.round((accepted.length / decided.length) * 100) : 0;

    return {
      openCount: openPipeline.length,
      openOneTime,
      openMrr,
      viewedCount: viewedHot.length,
      acceptedCount: accepted.length,
      acceptedOneTime,
      acceptedMrr,
      acceptanceRate,
      needsActionCount: active.filter(
        (p) =>
          (p.status === "accepted" && p.opportunityStatus === "open") || p.status === "rejected",
      ).length,
    };
  }, [proposals]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return proposals.filter((p) => {
      if (statusFilter === "active" && p.status === "superseded") return false;
      if (statusFilter !== "all" && statusFilter !== "active" && p.status !== statusFilter) {
        return false;
      }
      if (ownerFilter !== "all" && p.ownerUserId !== ownerFilter) return false;
      if (q) {
        const hay =
          `${p.code} ${p.title} ${p.customerName} ${p.opportunityTitle}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [proposals, search, statusFilter, ownerFilter]);

  async function handleCopyLink(id: string, token: string) {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/proposta/${token}`);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      // ignore
    }
  }

  function handleDuplicate(proposalId: string) {
    setFeedbackError(null);
    startTransition(async () => {
      const res = await duplicateCrmProposalRevisionAction(proposalId);
      if (!res.success) {
        setFeedbackError(res.error);
        return;
      }
      router.push(`/crm/proposals/${res.proposalId}/edit`);
    });
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="Propostas / Orçamentos"
        description="Elabore, envie pelo sistema com link interativo, acompanhe aberturas e converta em pedido, OS ou faturamento."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="outline" asChild>
              <Link href="/crm">Voltar ao Funil CRM</Link>
            </Button>
            <Button size="sm" className="gap-1.5" asChild>
              <Link href="/crm/proposals/new">
                <PlusIcon className="size-4" aria-hidden="true" />
                Novo Orçamento
              </Link>
            </Button>
          </div>
        }
      />

      {/* KPIs Executivos */}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Card>
          <CardContent className="p-4">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              Em negociação ({kpis.openCount})
            </p>
            <p className="mt-1 font-mono text-xl font-bold tabular-nums text-navy">
              {formatCurrency(kpis.openOneTime)}
            </p>
            <p className="text-xs text-muted-foreground">
              MRR em aberto: {formatCurrency(kpis.openMrr)}/mês
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              Visualizadas pelo cliente
            </p>
            <p className="mt-1 font-mono text-xl font-bold tabular-nums text-primary">
              {kpis.viewedCount}
            </p>
            <p className="text-xs text-muted-foreground">
              Quentes para follow-up imediato
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              Aprovadas ({kpis.acceptedCount})
            </p>
            <p className="mt-1 font-mono text-xl font-bold tabular-nums text-success">
              {formatCurrency(kpis.acceptedOneTime)}
            </p>
            <p className="text-xs text-muted-foreground">
              MRR aprovado: {formatCurrency(kpis.acceptedMrr)}/mês
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              Taxa de aprovação
            </p>
            <p className="mt-1 font-mono text-xl font-bold tabular-nums text-foreground">
              {kpis.acceptanceRate}%
            </p>
            <p className="text-xs text-muted-foreground">
              {kpis.needsActionCount > 0
                ? `${kpis.needsActionCount} aguardando fechamento/revisão`
                : "Nenhuma pendência imediata"}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Filtros */}
      <div className="flex flex-col gap-3 rounded-lg border bg-card p-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-1 rounded-md bg-muted/60 p-1">
          {[
            { id: "active", label: "Ativos" },
            { id: "draft", label: "Rascunhos" },
            { id: "sent", label: "Enviados" },
            { id: "viewed", label: "Visualizados" },
            { id: "accepted", label: "Aprovados" },
            { id: "rejected", label: "Ajustes" },
            { id: "expired", label: "Expirados" },
            { id: "all", label: "Todos (incl. revisões)" },
          ].map((tab) => {
            const active = statusFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
                  active
                    ? "bg-primary text-primary-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-52 flex-1 sm:flex-initial">
            <SearchIcon className="pointer-events-none absolute top-2 left-2.5 size-3.5 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar código, cliente ou título..."
              className="h-8 pl-8 text-xs"
            />
          </div>

          {canManageTeam ? (
            <Select value={ownerFilter} onValueChange={setOwnerFilter}>
              <SelectTrigger className="h-8 w-44 text-xs">
                <SelectValue placeholder="Responsável" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Toda a equipe</SelectItem>
                {owners.map((o) => (
                  <SelectItem key={o.userId} value={o.userId}>
                    {o.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : null}
        </div>
      </div>

      {feedbackError ? (
        <div className="rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-2.5 text-xs font-medium text-destructive">
          {feedbackError}
        </div>
      ) : null}

      {/* Tabela */}
      <Card>
        <CardContent className="p-0">
          {filtered.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-3 p-12 text-center">
              <FileSpreadsheetIcon className="size-10 text-muted-foreground/50" />
              <div className="space-y-1">
                <p className="text-sm font-semibold text-foreground">
                  Nenhuma proposta / orçamento encontrado
                </p>
                <p className="text-xs text-muted-foreground">
                  Crie um orçamento completo a partir do catálogo e envie com link interativo para
                  aprovação digital do cliente.
                </p>
              </div>
              <Button size="sm" asChild>
                <Link href="/crm/proposals/new">
                  <PlusIcon className="mr-1.5 size-4" />
                  Criar primeiro orçamento
                </Link>
              </Button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Código</TableHead>
                    <TableHead>Proposta / Cliente</TableHead>
                    <TableHead>Status &amp; Engajamento</TableHead>
                    <TableHead className="text-right">Valores</TableHead>
                    <TableHead>Validade</TableHead>
                    <TableHead className="text-right">Ações</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filtered.map((prop) => {
                    const statusLabel =
                      CRM_PROPOSAL_STATUS_LABELS[
                        prop.status as keyof typeof CRM_PROPOSAL_STATUS_LABELS
                      ] ?? prop.status;
                    const badgeClass =
                      STATUS_BADGE_CLASSES[prop.status] ?? "bg-muted text-muted-foreground";
                    const needsWinClose =
                      prop.status === "accepted" && prop.opportunityStatus === "open";

                    return (
                      <TableRow key={prop.id}>
                        <TableCell className="align-top whitespace-nowrap">
                          <Link
                            href={`/crm/proposals/${prop.id}`}
                            className="font-mono text-xs font-bold text-navy hover:text-primary hover:underline"
                          >
                            {prop.code}
                          </Link>
                          {prop.ownerName ? (
                            <p className="mt-0.5 text-[11px] text-muted-foreground">
                              {prop.ownerName}
                            </p>
                          ) : null}
                        </TableCell>

                        <TableCell className="align-top">
                          <Link
                            href={`/crm/proposals/${prop.id}`}
                            className="font-medium text-foreground hover:text-primary hover:underline"
                          >
                            {prop.title}
                          </Link>
                          <p className="mt-0.5 text-xs text-muted-foreground">
                            <span className="font-medium text-foreground/80">
                              {prop.customerName}
                            </span>{" "}
                            ·{" "}
                            <Link
                              href={`/crm/opportunities/${prop.opportunityId}`}
                              className="text-primary hover:underline"
                            >
                              {prop.opportunityTitle}
                            </Link>
                          </p>
                          {prop.rejectionReason ? (
                            <p className="mt-1 line-clamp-1 text-[11px] text-destructive">
                              Ajuste pedido: {prop.rejectionReason}
                            </p>
                          ) : null}
                        </TableCell>

                        <TableCell className="align-top">
                          <div className="flex flex-col items-start gap-1">
                            <span
                              className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${badgeClass}`}
                            >
                              {statusLabel}
                            </span>
                            {needsWinClose ? (
                              <Link
                                href={`/crm/opportunities/${prop.opportunityId}`}
                                className="inline-flex items-center gap-1 text-[11px] font-semibold text-success hover:underline"
                              >
                                <CheckCircle2Icon className="size-3" />
                                Concluir venda e faturar →
                              </Link>
                            ) : null}
                            <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                              {prop.sentCommsCount > 0 ? (
                                <span className="inline-flex items-center gap-1">
                                  <MailIcon className="size-3" />
                                  {prop.sentCommsCount} envio(s)
                                </span>
                              ) : null}
                              {prop.viewCount > 0 ? (
                                <span className="inline-flex items-center gap-1 font-medium text-primary">
                                  <EyeIcon className="size-3" />
                                  {prop.viewCount}x vista
                                </span>
                              ) : null}
                            </div>
                          </div>
                        </TableCell>

                        <TableCell className="align-top text-right font-mono text-xs tabular-nums whitespace-nowrap">
                          {prop.totalOneTimeAmount > 0 ? (
                            <p className="font-semibold text-foreground">
                              {formatCurrency(prop.totalOneTimeAmount)}
                            </p>
                          ) : null}
                          {prop.totalMrrAmount > 0 ? (
                            <p className="font-semibold text-primary">
                              {formatCurrency(prop.totalMrrAmount)}/mês
                            </p>
                          ) : null}
                        </TableCell>

                        <TableCell className="align-top text-xs whitespace-nowrap text-muted-foreground">
                          {formatYmdBr(prop.validUntil)}
                        </TableCell>

                        <TableCell className="align-top text-right whitespace-nowrap">
                          <div className="flex items-center justify-end gap-1">
                            <Button size="sm" variant="outline" className="h-7 px-2 text-xs" asChild>
                              <Link href={`/crm/proposals/${prop.id}`}>Abrir</Link>
                            </Button>
                            {prop.rawStatus === "draft" ? (
                              <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" asChild>
                                <Link href={`/crm/proposals/${prop.id}/edit`} title="Editar rascunho">
                                  <PencilIcon className="size-3.5" />
                                </Link>
                              </Button>
                            ) : prop.rawStatus !== "superseded" ? (
                              <Button
                                size="sm"
                                variant="ghost"
                                className="h-7 px-2 text-xs"
                                disabled={isPending}
                                onClick={() => handleDuplicate(prop.id)}
                                title="Criar nova revisão (v+1)"
                              >
                                <CopyPlusIcon className="size-3.5" />
                              </Button>
                            ) : null}
                            <Button
                              size="sm"
                              variant="ghost"
                              className="h-7 px-2 text-xs"
                              onClick={() => handleCopyLink(prop.id, prop.publicToken)}
                              title="Copiar link interativo"
                            >
                              {copiedId === prop.id ? (
                                <CheckIcon className="size-3.5 text-success" />
                              ) : (
                                <CopyIcon className="size-3.5" />
                              )}
                            </Button>
                            <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" asChild>
                              <a
                                href={`/proposta/${prop.publicToken}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                title="Visualizar como cliente"
                              >
                                <ExternalLinkIcon className="size-3.5" />
                              </a>
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
