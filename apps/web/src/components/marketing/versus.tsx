"use client";

import { CheckIcon, ClockIcon, MinusIcon, SparklesIcon, XIcon } from "lucide-react";
import { motion, useInView } from "motion/react";
import { useId, useRef, useState } from "react";

import {
  AnimatedNumber,
  EASE_OUT,
  Reveal,
  WordsReveal,
} from "@/components/marketing/motion-primitives";
import { cn } from "@/lib/utils";

const MINUTES_PER_MANUAL_NOTE = 4;
const FACILA_BATCH_MINUTES = 2;
const MAX_CONTRACTS = 200;
const MAX_MINUTES = MAX_CONTRACTS * MINUTES_PER_MANUAL_NOTE;

type Support = "yes" | "no" | "partial";

const COMPARISON: ReadonlyArray<{ feature: string; gov: Support; govNote?: string }> = [
  { feature: "Emissão de NFS-e no padrão nacional", gov: "yes" },
  { feature: "Cadastro de contratos recorrentes", gov: "no" },
  { feature: "Faturamento de todos os contratos em lote", gov: "no" },
  { feature: "Emissão automática em fila, com retentativa", gov: "no" },
  { feature: "Contas a receber gerado a cada lote", gov: "no" },
  { feature: "Reajuste por IPCA, IGP-M ou INPC", gov: "no" },
  { feature: "Trava contra nota duplicada na competência", gov: "no" },
  { feature: "Baixa de recebimentos via Pix, boleto ou TED", gov: "no" },
  { feature: "DANFSe e XML organizados por cliente", gov: "partial", govNote: "busca manual no portal" },
];

function formatDuration(totalMinutes: number) {
  const minutes = Math.max(0, Math.round(totalMinutes));
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `${rest} min`;
  return rest === 0 ? `${hours}h` : `${hours}h ${String(rest).padStart(2, "0")}min`;
}

export function Versus() {
  const sliderId = useId();
  const barsRef = useRef<HTMLDivElement>(null);
  const barsInView = useInView(barsRef, { once: true, margin: "-60px" });
  const [contracts, setContracts] = useState(40);

  const manualMinutes = contracts * MINUTES_PER_MANUAL_NOTE;
  const savedHoursYear = ((manualMinutes - FACILA_BATCH_MINUTES) * 12) / 60;
  const manualWidth = Math.max((manualMinutes / MAX_MINUTES) * 100, 4);
  const facilaWidth = Math.max((FACILA_BATCH_MINUTES / MAX_MINUTES) * 100, 1.5);

  return (
    <section id="comparativo" className="relative scroll-mt-24 bg-background pb-28 sm:pb-40">
      <div className="mx-auto max-w-6xl px-6">
        <div className="max-w-3xl">
          <Reveal>
            <p className="text-sm font-semibold tracking-wide text-primary uppercase">
              Por que não o emissor gratuito?
            </p>
          </Reveal>
          <h2 className="mt-4 text-4xl leading-[1.02] font-semibold tracking-[-0.04em] text-navy sm:text-6xl">
            <WordsReveal text="O gratuito emite uma nota." />{" "}
            <WordsReveal text="O Facila" delay={0.25} />{" "}
            <WordsReveal
              text="fatura o seu mês."
              delay={0.35}
              wordClassName="font-display font-normal italic tracking-[-0.02em] text-primary"
            />
          </h2>
        </div>

        <div className="mt-14 grid gap-6 lg:grid-cols-5">
          {/* Calculadora interativa */}
          <Reveal className="lg:col-span-3">
            <div className="relative flex h-full flex-col overflow-hidden rounded-[2rem] bg-navy p-7 text-primary-foreground sm:p-10">
              <div
                aria-hidden
                className="absolute -top-32 -right-32 size-96 rounded-full bg-primary/40 blur-[100px]"
              />
              <div className="relative flex flex-1 flex-col justify-between gap-10">
                <div>
                  <label htmlFor={sliderId} className="text-sm font-medium text-primary-foreground/70">
                    Quantos contratos você fatura por mês?
                  </label>
                  <div className="mt-2 flex items-baseline gap-3">
                    <span className="text-6xl font-semibold tracking-tight tabular-nums sm:text-7xl">
                      {contracts}
                    </span>
                    <span className="text-primary-foreground/60">contratos</span>
                  </div>

                  <input
                    id={sliderId}
                    type="range"
                    min={5}
                    max={MAX_CONTRACTS}
                    step={5}
                    value={contracts}
                    onChange={(event) => setContracts(Number(event.target.value))}
                    className="mt-6 h-2 w-full cursor-grab appearance-none rounded-full bg-primary-foreground/15 accent-glow active:cursor-grabbing [&::-webkit-slider-thumb]:size-6 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:border-4 [&::-webkit-slider-thumb]:border-primary-foreground [&::-webkit-slider-thumb]:bg-glow [&::-webkit-slider-thumb]:shadow-lg"
                  />
                </div>

                <div ref={barsRef} className="space-y-6">
                  <Bar
                    active={barsInView}
                    label="Emissor gratuito"
                    detail=" · nota por nota"
                    value={formatDuration(manualMinutes)}
                    width={manualWidth}
                    className="bg-primary-foreground/25"
                    icon={<ClockIcon className="size-4" aria-hidden />}
                  />
                  <Bar
                    active={barsInView}
                    label="Facila"
                    detail=" · um único lote"
                    value={`~${FACILA_BATCH_MINUTES} min`}
                    width={facilaWidth}
                    className="bg-gradient-to-r from-glow to-mint"
                    icon={<SparklesIcon className="size-4 text-mint" aria-hidden />}
                  />
                </div>

                <div className="flex flex-wrap items-end justify-between gap-4 border-t border-primary-foreground/10 pt-8">
                  <div>
                    <p className="text-sm text-primary-foreground/60">Você recupera cerca de</p>
                    <p className="mt-1 text-5xl font-semibold tracking-tight text-mint sm:text-6xl">
                      <AnimatedNumber value={savedHoursYear} /> horas
                    </p>
                    <p className="text-sm text-primary-foreground/60">por ano para cuidar do seu negócio.</p>
                  </div>
                  <p className="max-w-[14rem] text-xs text-primary-foreground/60">
                    *Estimativa considerando ~{MINUTES_PER_MANUAL_NOTE} min por nota digitada manualmente.
                  </p>
                </div>
              </div>
            </div>
          </Reveal>

          {/* Comparativo */}
          <Reveal delay={0.15} className="lg:col-span-2">
            <div className="h-full rounded-[2rem] border border-border bg-card p-6 sm:p-8">
              <div className="grid grid-cols-[1fr_auto_auto] items-center gap-x-4 border-b border-border pb-4 text-xs font-semibold text-muted-foreground uppercase">
                <span>Recurso</span>
                <span className="w-16 text-center">Gratuito</span>
                <span className="w-16 text-center text-primary">Facila</span>
              </div>
              <ul>
                {COMPARISON.map((row, index) => (
                  <motion.li
                    key={row.feature}
                    initial={{ opacity: 0, x: 16 }}
                    whileInView={{ opacity: 1, x: 0 }}
                    viewport={{ once: true, margin: "-40px" }}
                    transition={{ duration: 0.5, delay: index * 0.05, ease: EASE_OUT }}
                    className="grid grid-cols-[1fr_auto_auto] items-center gap-x-4 border-b border-border/70 py-3.5 last:border-0"
                  >
                    <span className="text-sm text-foreground">
                      {row.feature}
                      {row.govNote ? (
                        <span className="block text-xs text-muted-foreground">Gratuito: {row.govNote}</span>
                      ) : null}
                    </span>
                    <span className="flex w-16 justify-center">
                      <SupportIcon support={row.gov} />
                    </span>
                    <span className="flex w-16 justify-center">
                      <motion.span
                        initial={{ scale: 0 }}
                        whileInView={{ scale: 1 }}
                        viewport={{ once: true }}
                        transition={{ type: "spring", stiffness: 400, damping: 15, delay: 0.2 + index * 0.05 }}
                        className="flex size-6 items-center justify-center rounded-full bg-primary text-primary-foreground"
                      >
                        <CheckIcon className="size-3.5" strokeWidth={3} aria-label="Sim" />
                      </motion.span>
                    </span>
                  </motion.li>
                ))}
              </ul>
            </div>
          </Reveal>
        </div>
      </div>
    </section>
  );
}

function SupportIcon({ support }: { support: Support }) {
  if (support === "yes") {
    return (
      <span className="flex size-6 items-center justify-center rounded-full bg-muted text-muted-foreground">
        <CheckIcon className="size-3.5" strokeWidth={3} aria-label="Sim" />
      </span>
    );
  }
  if (support === "partial") {
    return (
      <span className="flex size-6 items-center justify-center rounded-full bg-warning-soft text-warning">
        <MinusIcon className="size-3.5" strokeWidth={3} aria-label="Parcial" />
      </span>
    );
  }
  return (
    <span className="flex size-6 items-center justify-center rounded-full bg-destructive/10 text-destructive">
      <XIcon className="size-3.5" strokeWidth={3} aria-label="Não" />
    </span>
  );
}

function Bar({
  label,
  detail,
  value,
  width,
  className,
  icon,
  active,
}: {
  label: string;
  detail: string;
  value: string;
  width: number;
  className: string;
  icon: React.ReactNode;
  active: boolean;
}) {
  return (
    <div>
      <div className="flex items-center justify-between gap-3 text-sm">
        <span className="flex items-center gap-2 text-primary-foreground/75">
          {icon}
          <span>
            {label}
            <span className="hidden sm:inline">{detail}</span>
          </span>
        </span>
        <span className="font-semibold whitespace-nowrap tabular-nums">{value}</span>
      </div>
      <div className="mt-2.5 h-3 overflow-hidden rounded-full bg-primary-foreground/5">
        <motion.div
          className={cn("h-full rounded-full", className)}
          initial={{ width: 0 }}
          animate={{ width: active ? `${width}%` : 0 }}
          transition={{ type: "spring", stiffness: 80, damping: 18 }}
        />
      </div>
    </div>
  );
}
