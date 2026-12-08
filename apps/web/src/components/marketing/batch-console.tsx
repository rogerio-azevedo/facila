"use client";

import {
  BarChart3Icon,
  CheckIcon,
  FileTextIcon,
  LayersIcon,
  LayoutDashboardIcon,
  Loader2Icon,
  ReceiptTextIcon,
  UsersIcon,
  WalletIcon,
  ZapIcon,
} from "lucide-react";
import { AnimatePresence, motion, useInView, useReducedMotion } from "motion/react";
import { useEffect, useRef, useState } from "react";

import { FacilaSymbol } from "@/components/brand/facila-logo";
import { EASE_OUT } from "@/components/marketing/motion-primitives";
import { cn } from "@/lib/utils";

const TOTAL = 48;
const TOTAL_AMOUNT = 84320;
const PER_ROW = TOTAL / 8;

const ROWS = [
  { initials: "AC", name: "Atlas Consultoria", plan: "Mensal · venc. dia 10", value: "R$ 2.400,00" },
  { initials: "N7", name: "Nuvem Sete Tecnologia", plan: "Suporte · venc. dia 10", value: "R$ 3.150,00" },
  { initials: "SP", name: "Studio Ponto Design", plan: "Fee mensal · venc. dia 5", value: "R$ 1.890,00" },
  { initials: "RL", name: "Rocha & Lima Advogados", plan: "Assessoria · venc. dia 10", value: "R$ 4.200,00" },
  { initials: "OM", name: "Órbita Marketing", plan: "Fee mensal · venc. dia 5", value: "R$ 2.750,00" },
  { initials: "PE", name: "Prisma Engenharia", plan: "Manutenção · venc. dia 15", value: "R$ 1.320,00" },
  { initials: "CV", name: "Clínica Vitta", plan: "Licença · venc. dia 10", value: "R$ 980,00" },
  { initials: "VC", name: "Vértice Contabilidade", plan: "Mensal · venc. dia 10", value: "R$ 1.640,00" },
] as const;

const NAV = [
  { icon: LayoutDashboardIcon, label: "Painel" },
  { icon: UsersIcon, label: "Clientes" },
  { icon: FileTextIcon, label: "Contratos" },
  { icon: LayersIcon, label: "Faturamento", active: true },
  { icon: ReceiptTextIcon, label: "Notas fiscais" },
  { icon: WalletIcon, label: "Contas a receber" },
] as const;

type Phase = "idle" | "running" | "done";
type RowStatus = "queued" | "emitting" | "authorized";

const currency = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
  maximumFractionDigits: 0,
});

function rowStatus(index: number, processed: number): RowStatus {
  if (processed >= (index + 1) * PER_ROW) return "authorized";
  if (processed > index * PER_ROW) return "emitting";
  return "queued";
}

/** Demonstração viva do faturamento em lote: o cursor clica e as notas saem sozinhas. */
export function BatchConsole() {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { margin: "-15% 0px -15% 0px" });
  const reduce = useReducedMotion();
  const [phase, setPhase] = useState<Phase>("idle");
  const [processed, setProcessed] = useState(0);

  useEffect(() => {
    if (reduce || !inView) return;

    if (phase === "idle") {
      const timeout = window.setTimeout(() => setPhase("running"), 2400);
      return () => window.clearTimeout(timeout);
    }

    if (phase === "running") {
      let count = 0;
      const interval = window.setInterval(() => {
        count += 1;
        setProcessed(count);
        if (count >= TOTAL) {
          window.clearInterval(interval);
          setPhase("done");
        }
      }, 70);
      return () => window.clearInterval(interval);
    }

    const timeout = window.setTimeout(() => {
      setProcessed(0);
      setPhase("idle");
    }, 4200);
    return () => window.clearTimeout(timeout);
  }, [phase, inView, reduce]);

  const shownPhase: Phase = reduce ? "done" : phase;
  const shown = reduce ? TOTAL : processed;
  const pct = shown / TOTAL;
  const seconds = Math.round(pct * 94);

  return (
    <div
      ref={ref}
      aria-hidden
      className="relative overflow-hidden rounded-[1.25rem] border border-primary-foreground/15 bg-card text-card-foreground shadow-[0_50px_140px_-30px] shadow-primary/50 ring-8 ring-primary-foreground/[0.04] sm:rounded-[1.6rem]"
    >
      {/* Window chrome */}
      <div className="flex items-center gap-3 border-b border-border bg-muted/60 px-4 py-3">
        <div className="flex gap-1.5" aria-hidden>
          <span className="size-2.5 rounded-full bg-destructive/70" />
          <span className="size-2.5 rounded-full bg-warning/70" />
          <span className="size-2.5 rounded-full bg-success/70" />
        </div>
        <div className="mx-auto hidden rounded-full border border-border bg-card px-4 py-1 text-[11px] text-muted-foreground sm:block">
          app.facila.com.br/faturamento
        </div>
        <span className="ml-auto text-[11px] font-medium text-muted-foreground sm:ml-0">Dez/2026</span>
      </div>

      <div className="flex">
        {/* Sidebar */}
        <aside className="hidden w-52 shrink-0 flex-col gap-1 border-r border-border bg-sidebar p-3 md:flex">
          <div className="mb-3 flex items-center gap-2 px-2 pt-1">
            <FacilaSymbol className="size-6" />
            <span className="text-sm font-semibold text-navy">Facila</span>
          </div>
          {NAV.map((item) => (
            <div
              key={item.label}
              className={cn(
                "flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px]",
                "active" in item && item.active
                  ? "bg-sidebar-accent font-medium text-sidebar-accent-foreground"
                  : "text-muted-foreground",
              )}
            >
              <item.icon className="size-4" aria-hidden />
              {item.label}
            </div>
          ))}
        </aside>

        {/* Main */}
        <div className="min-w-0 flex-1 p-4 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-base font-semibold text-navy sm:text-lg">Faturamento em lote</p>
              <p className="text-xs text-muted-foreground">
                Competência dezembro/2026 · {TOTAL} contratos ativos
              </p>
            </div>

            <div className="relative">
              <motion.div
                animate={
                  shownPhase === "running" && shown < 2 ? { scale: [1, 0.94, 1] } : { scale: 1 }
                }
                transition={{ duration: 0.3 }}
                className={cn(
                  "flex h-9 items-center gap-2 rounded-full px-4 text-xs font-semibold transition-colors duration-500",
                  shownPhase === "idle" && "bg-primary text-primary-foreground shadow-lg shadow-primary/30",
                  shownPhase === "running" && "bg-accent text-primary",
                  shownPhase === "done" && "bg-success text-primary-foreground",
                )}
              >
                {shownPhase === "idle" ? (
                  <>
                    <ZapIcon className="size-3.5" aria-hidden /> Faturar {TOTAL} contratos
                  </>
                ) : shownPhase === "running" ? (
                  <>
                    <Loader2Icon className="size-3.5 animate-spin" aria-hidden /> Emitindo notas…
                  </>
                ) : (
                  <>
                    <CheckIcon className="size-3.5" aria-hidden /> Lote concluído
                  </>
                )}
              </motion.div>

              {/* Cursor fake que "clica" no botão */}
              <AnimatePresence>
                {shownPhase === "idle" && !reduce ? (
                  <motion.svg
                    key="cursor"
                    viewBox="0 0 24 24"
                    aria-hidden
                    className="pointer-events-none absolute top-1/2 left-1/2 size-6 fill-navy stroke-primary-foreground drop-shadow-lg"
                    strokeWidth={1.5}
                    initial={{ x: 140, y: 120, opacity: 0 }}
                    animate={{ x: 6, y: 2, opacity: 1, scale: [1, 1, 1, 0.82, 1] }}
                    exit={{ opacity: 0, transition: { duration: 0.2 } }}
                    transition={{
                      duration: 2.2,
                      ease: EASE_OUT,
                      scale: { duration: 2.4, times: [0, 0.7, 0.85, 0.92, 1] },
                    }}
                  >
                    <path d="M4 2l16 9-7 2-3 7z" />
                  </motion.svg>
                ) : null}
              </AnimatePresence>
            </div>
          </div>

          {/* KPIs */}
          <div className="mt-5 grid grid-cols-3 gap-2 sm:gap-3">
            <Kpi label="Notas autorizadas" shortLabel="Notas" value={`${shown}/${TOTAL}`} accent />
            <Kpi label="Valor faturado" shortLabel="Faturado" value={currency.format(Math.round(TOTAL_AMOUNT * pct))} />
            <Kpi label="Tempo do lote" shortLabel="Tempo" value={`0${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`} />
          </div>

          {/* Progress */}
          <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-muted">
            <motion.div
              className="h-full rounded-full bg-gradient-to-r from-primary via-glow to-success"
              animate={{ width: `${pct * 100}%` }}
              transition={{ duration: 0.25, ease: "linear" }}
            />
          </div>

          {/* Rows */}
          <ul className="mt-4 divide-y divide-border rounded-xl border border-border">
            {ROWS.map((row, index) => {
              const status = shownPhase === "idle" ? "queued" : rowStatus(index, shown);
              return (
                <li
                  key={row.name}
                  className={cn(
                    "flex items-center gap-3 px-3 py-2.5 transition-colors duration-700 sm:px-4",
                    status === "authorized" && "bg-success-soft/50",
                    index > 4 && "hidden sm:flex",
                  )}
                >
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-accent text-[11px] font-semibold text-navy">
                    {row.initials}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13px] font-medium text-foreground">{row.name}</p>
                    <p className="truncate text-[11px] text-muted-foreground">{row.plan}</p>
                  </div>
                  <span className="hidden text-[13px] font-medium text-foreground tabular-nums sm:block">
                    {row.value}
                  </span>
                  <StatusPill status={status} />
                </li>
              );
            })}
          </ul>

          <p className="mt-3 flex items-center gap-1.5 text-[11px] text-muted-foreground">
            <BarChart3Icon className="size-3.5" aria-hidden />
            Contas a receber geradas automaticamente para cada contrato do lote.
          </p>
        </div>
      </div>
    </div>
  );
}

function Kpi({
  label,
  shortLabel,
  value,
  accent,
}: {
  label: string;
  shortLabel: string;
  value: string;
  accent?: boolean;
}) {
  return (
    <div className="rounded-xl border border-border bg-background/60 p-2.5 sm:p-3">
      <p className="truncate text-[10px] text-muted-foreground sm:text-[11px]">
        <span className="sm:hidden">{shortLabel}</span>
        <span className="hidden sm:inline">{label}</span>
      </p>
      <p
        className={cn(
          "mt-0.5 truncate text-[13px] font-semibold tabular-nums sm:text-lg",
          accent ? "text-primary" : "text-navy",
        )}
      >
        {value}
      </p>
    </div>
  );
}

const STATUS_STYLES: Record<RowStatus, { label: string; className: string }> = {
  queued: { label: "Na fila", className: "bg-muted text-muted-foreground" },
  emitting: { label: "Emitindo", className: "bg-accent text-primary" },
  authorized: { label: "Autorizada", className: "bg-success-soft text-success" },
};

function StatusPill({ status }: { status: RowStatus }) {
  const style = STATUS_STYLES[status];
  return (
    <span className="relative inline-flex w-[5.75rem] shrink-0 justify-end sm:w-[6.5rem]">
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span
          key={status}
          initial={{ opacity: 0, y: 8, scale: 0.9 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -8, scale: 0.9 }}
          transition={{ duration: 0.3, ease: EASE_OUT }}
          className={cn(
            "inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium",
            style.className,
          )}
        >
          {status === "emitting" ? <Loader2Icon className="size-3 animate-spin" aria-hidden /> : null}
          {status === "authorized" ? <CheckIcon className="size-3" aria-hidden /> : null}
          {style.label}
        </motion.span>
      </AnimatePresence>
    </span>
  );
}
