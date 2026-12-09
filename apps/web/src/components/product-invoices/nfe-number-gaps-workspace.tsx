"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Hash,
  Send,
} from "lucide-react";

import { inutilizeProductInvoiceRangeAction } from "@/actions/product-invoice-inutilizations";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type Props = {
  issuerOptions: Array<{
    id: string;
    name: string;
    defaultEnvironment: "homologacao" | "producao";
    defaultSeries: number;
  }>;
  selectedIssuerId: string;
  environment: "homologacao" | "producao";
  series: number;
  maxNumber: number;
  detectedGaps: Array<{ start: number; end: number }>;
  inutilizations: Array<{
    id: string;
    issuerName: string;
    environment: "homologacao" | "producao";
    year: number;
    series: number;
    startNumber: number;
    endNumber: number;
    justification: string;
    status: string;
    cStat: string | null;
    xMotivo: string | null;
    protocol: string | null;
    createdAt: string;
  }>;
};

export function NfeNumberGapsWorkspace({
  issuerOptions,
  selectedIssuerId,
  environment,
  series,
  maxNumber,
  detectedGaps,
  inutilizations,
}: Props) {
  const router = useRouter();
  const [issuerId, setIssuerId] = useState(selectedIssuerId);
  const [env, setEnv] = useState<"homologacao" | "producao">(environment);
  const [ser, setSer] = useState(String(series));

  const [startNum, setStartNum] = useState(
    detectedGaps[0] ? String(detectedGaps[0].start) : "",
  );
  const [endNum, setEndNum] = useState(
    detectedGaps[0] ? String(detectedGaps[0].end) : "",
  );
  const [justification, setJustification] = useState(
    "Salto de numeração por descarte de nota rejeitada ou falha operacional.",
  );
  const [feedback, setFeedback] = useState<{ kind: "ok" | "error"; text: string } | null>(
    null,
  );
  const [isPending, startTransition] = useTransition();

  function applyFilter(e: React.FormEvent) {
    e.preventDefault();
    const qs = new URLSearchParams({
      issuerId,
      environment: env,
      series: ser,
    });
    router.push(`/product-invoices/number-gaps?${qs.toString()}`);
  }

  function submitInut(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    startTransition(async () => {
      const res = await inutilizeProductInvoiceRangeAction({
        issuerId,
        environment: env,
        series: Number(ser),
        startNumber: Number(startNum),
        endNumber: Number(endNum),
        justification,
      });
      if (res.ok) {
        setFeedback({ kind: "ok", text: res.message });
        router.refresh();
      } else {
        setFeedback({ kind: "error", text: res.error });
      }
    });
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Salto de Numeração & Inutilização NF-e"
        description="Detecte automaticamente números pulados ou descartados e homologue a inutilização junto à SEFAZ (NFeInutilizacao4)."
        actions={
          <Button variant="outline" asChild>
            <Link href="/product-invoices">
              <ArrowLeft className="mr-1.5 h-4 w-4" />
              Voltar para NF-e
            </Link>
          </Button>
        }
      />

      {feedback ? (
        <div
          className={`flex items-center gap-2 rounded-lg border px-4 py-3 text-sm ${
            feedback.kind === "ok"
              ? "border-success/30 bg-success-soft text-success-foreground"
              : "border-destructive/30 bg-destructive/10 text-destructive"
          }`}
        >
          {feedback.kind === "ok" ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          ) : (
            <AlertTriangle className="h-4 w-4 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      ) : null}

      <form
        onSubmit={applyFilter}
        className="flex flex-wrap items-end gap-3 rounded-xl border border-border bg-card p-4"
      >
        <div className="space-y-1 min-w-52 flex-1">
          <Label>Emissor</Label>
          <select
            value={issuerId}
            onChange={(e) => setIssuerId(e.target.value)}
            className="flex h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
          >
            {issuerOptions.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-1">
          <Label>Ambiente</Label>
          <select
            value={env}
            onChange={(e) => setEnv(e.target.value as "homologacao" | "producao")}
            className="flex h-9 rounded-md border border-input bg-background px-3 text-sm"
          >
            <option value="homologacao">Homologação</option>
            <option value="producao">Produção</option>
          </select>
        </div>
        <div className="space-y-1 w-28">
          <Label>Série</Label>
          <Input
            type="number"
            min={1}
            max={999}
            value={ser}
            onChange={(e) => setSer(e.target.value)}
          />
        </div>
        <Button type="submit" variant="outline">
          Verificar Saltos
        </Button>
      </form>

      {/* Detected gaps */}
      <section className="rounded-xl border border-border bg-card p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-foreground">
            Saltos detectados automaticamente (até nº {maxNumber})
          </h2>
        </div>
        {detectedGaps.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Nenhum salto pendente encontrado nesta série/ambiente.
          </p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {detectedGaps.map((gap) => (
              <button
                key={`${gap.start}-${gap.end}`}
                type="button"
                onClick={() => {
                  setStartNum(String(gap.start));
                  setEndNum(String(gap.end));
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-warning/40 bg-warning-soft px-3 py-1.5 text-xs font-semibold text-warning-foreground hover:opacity-90"
              >
                <Hash className="h-3.5 w-3.5" />
                {gap.start === gap.end
                  ? `Nº ${gap.start}`
                  : `Faixa ${gap.start} até ${gap.end}`}
                <span className="underline ml-1">Selecionar</span>
              </button>
            ))}
          </div>
        )}
      </section>

      {/* Inutilization Form */}
      <form
        onSubmit={submitInut}
        className="rounded-xl border border-border bg-card p-5 space-y-4"
      >
        <h2 className="text-sm font-semibold text-foreground">
          Solicitar Inutilização na SEFAZ
        </h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="inut-start">Número Inicial</Label>
            <Input
              id="inut-start"
              type="number"
              min={1}
              required
              value={startNum}
              onChange={(e) => setStartNum(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="inut-end">Número Final</Label>
            <Input
              id="inut-end"
              type="number"
              min={1}
              required
              value={endNum}
              onChange={(e) => setEndNum(e.target.value)}
            />
          </div>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="inut-just">Justificativa (mínimo 15 caracteres)</Label>
          <Input
            id="inut-just"
            required
            minLength={15}
            maxLength={255}
            value={justification}
            onChange={(e) => setJustification(e.target.value)}
          />
        </div>
        <div className="flex justify-end">
          <Button type="submit" disabled={isPending || !issuerId || !startNum || !endNum}>
            <Send className="mr-1.5 h-4 w-4" />
            {isPending ? "Enviando para SEFAZ..." : "Inutilizar Faixa na SEFAZ"}
          </Button>
        </div>
      </form>

      {/* History */}
      <section className="overflow-x-auto rounded-xl border border-border bg-card">
        <div className="border-b border-border px-5 py-3">
          <h3 className="text-sm font-semibold text-foreground">
            Histórico de Inutilizações ({inutilizations.length})
          </h3>
        </div>
        <table className="w-full text-sm">
          <thead className="bg-muted/40 text-left text-xs font-semibold uppercase text-muted-foreground">
            <tr>
              <th className="px-4 py-2.5">Emissor / Série</th>
              <th className="px-4 py-2.5">Faixa</th>
              <th className="px-4 py-2.5">Ambiente</th>
              <th className="px-4 py-2.5">Status / Protocolo</th>
              <th className="px-4 py-2.5">Data</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {inutilizations.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-muted-foreground">
                  Nenhuma inutilização registrada.
                </td>
              </tr>
            ) : (
              inutilizations.map((u) => (
                <tr key={u.id}>
                  <td className="px-4 py-2.5">
                    <div className="font-medium text-foreground">{u.issuerName}</div>
                    <div className="text-xs text-muted-foreground">
                      Série {u.series} · Ano {u.year}
                    </div>
                  </td>
                  <td className="px-4 py-2.5 font-mono font-semibold">
                    {u.startNumber === u.endNumber
                      ? u.startNumber
                      : `${u.startNumber} – ${u.endNumber}`}
                  </td>
                  <td className="px-4 py-2.5 text-xs">
                    {u.environment === "producao" ? "Produção" : "Homologação"}
                  </td>
                  <td className="px-4 py-2.5 text-xs">
                    <span
                      className={`inline-flex rounded-full px-2 py-0.5 font-medium ${
                        u.status === "authorized"
                          ? "bg-success-soft text-success-foreground"
                          : "bg-destructive/15 text-destructive"
                      }`}
                    >
                      {u.status === "authorized" ? "Homologada" : u.status}
                    </span>
                    <div className="mt-0.5 text-muted-foreground">
                      {u.protocol ? `Prot. ${u.protocol} · ` : ""}
                      {u.cStat ? `[${u.cStat}] ` : ""}
                      {u.xMotivo}
                    </div>
                  </td>
                  <td className="px-4 py-2.5 text-xs text-muted-foreground">
                    {new Date(u.createdAt).toLocaleString("pt-BR")}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </section>
    </div>
  );
}
