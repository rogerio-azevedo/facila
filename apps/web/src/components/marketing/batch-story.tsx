"use client";

import {
  AlertTriangleIcon,
  CalendarDaysIcon,
  CheckIcon,
  FileTextIcon,
  LayersIcon,
  ReceiptTextIcon,
  TrendingUpIcon,
  WalletIcon,
} from "lucide-react";
import {
  AnimatePresence,
  motion,
  useMotionValueEvent,
  useScroll,
  useSpring,
} from "motion/react";
import { useRef, useState } from "react";

import { AnimatedNumber, EASE_OUT, Reveal, WordsReveal } from "@/components/marketing/motion-primitives";
import { cn } from "@/lib/utils";

const STEPS = [
  {
    icon: FileTextIcon,
    kicker: "01 · Contratos",
    title: "Cadastre uma vez. Fature para sempre.",
    body: "Valor, dia de vencimento, vigência, contrato em PDF e índice de reajuste. Tudo no lugar certo — você nunca mais redigita os mesmos dados.",
  },
  {
    icon: LayersIcon,
    kicker: "02 · Lote",
    title: "Escolha a competência. O lote se monta sozinho.",
    body: "O Facila reúne todos os contratos ativos do mês, mostra uma prévia clara e ignora automaticamente o que já foi faturado. Zero nota duplicada.",
  },
  {
    icon: ReceiptTextIcon,
    kicker: "03 · Emissão automática",
    title: "As notas saem sozinhas.",
    body: "As NFS-e entram numa fila e são enviadas uma a uma ao ambiente nacional. Se o servidor do governo oscilar, você reenvia só o que falhou.",
  },
  {
    icon: WalletIcon,
    kicker: "04 · Financeiro",
    title: "Do faturado ao recebido, numa tela só.",
    body: "Cada lote gera o contas a receber. Dê baixa via Pix, boleto ou transferência e saiba exatamente o que entrou e o que está pendente.",
  },
] as const;

export function BatchStory() {
  const ref = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start center", "end center"] });
  const progress = useSpring(scrollYProgress, { stiffness: 120, damping: 30 });

  useMotionValueEvent(scrollYProgress, "change", (latest) => {
    setActive(Math.min(STEPS.length - 1, Math.max(0, Math.floor(latest * STEPS.length))));
  });

  return (
    <section
      id="lote"
      className="relative scroll-mt-16 overflow-clip rounded-[2.5rem] bg-ink text-primary-foreground sm:rounded-[4rem]"
    >
      <div aria-hidden className="pointer-events-none absolute inset-0">
        <div className="absolute top-0 left-1/2 h-[40rem] w-[70rem] -translate-x-1/2 rounded-full bg-primary/20 blur-[160px]" />
      </div>

      <div className="relative mx-auto max-w-6xl px-6 pt-28 sm:pt-36">
        <div className="mx-auto max-w-3xl text-center">
          <Reveal>
            <span className="inline-flex items-center gap-2 rounded-full border border-glow/30 bg-glow/10 px-3 py-1 text-xs font-semibold tracking-wide text-glow uppercase">
              <LayersIcon className="size-3.5" aria-hidden />O grande diferencial
            </span>
          </Reveal>
          <h2 className="mt-6 text-4xl leading-[1.02] font-semibold tracking-[-0.04em] sm:text-6xl">
            <WordsReveal text="Faturamento em lote." />{" "}
            <WordsReveal
              text="Sem perder o dia."
              delay={0.2}
              wordClassName="font-display font-normal italic tracking-[-0.02em] text-glow"
            />
          </h2>
          <Reveal delay={0.3}>
            <p className="mt-6 text-lg text-primary-foreground/60">
              Para quem tem contratos recorrentes e precisa emitir tudo no mesmo dia. Veja o mês inteiro
              acontecer em quatro movimentos.
            </p>
          </Reveal>
        </div>

        <div ref={ref} className="relative mt-16 pb-24 sm:mt-24 lg:grid lg:grid-cols-2 lg:gap-16 lg:pb-0">
          {/* Visual fixo (desktop) */}
          <div className="hidden lg:block">
            <div className="sticky top-0 flex h-screen items-center">
              <div className="relative w-full">
                <SceneFrame>
                  <AnimatePresence mode="wait">
                    <motion.div
                      key={active}
                      initial={{ opacity: 0, scale: 0.94, filter: "blur(12px)" }}
                      animate={{ opacity: 1, scale: 1, filter: "blur(0px)" }}
                      exit={{ opacity: 0, scale: 1.04, filter: "blur(12px)" }}
                      transition={{ duration: 0.5, ease: EASE_OUT }}
                      className="h-full"
                    >
                      <Scene step={active} />
                    </motion.div>
                  </AnimatePresence>
                </SceneFrame>
              </div>
            </div>
          </div>

          {/* Passos */}
          <div className="relative">
            <div aria-hidden className="absolute top-0 bottom-0 left-[1.15rem] hidden w-px bg-primary-foreground/10 lg:block">
              <motion.div className="h-full w-full origin-top bg-gradient-to-b from-glow to-mint" style={{ scaleY: progress }} />
            </div>

            {STEPS.map((step, index) => (
              <div key={step.kicker} className="flex flex-col justify-center py-10 lg:min-h-[85vh] lg:py-0 lg:pl-16">
                <div className="mb-8 lg:hidden">
                  <SceneFrame>
                    <Scene step={index} />
                  </SceneFrame>
                </div>
                <motion.div
                  animate={{ opacity: active === index ? 1 : 0.3 }}
                  transition={{ duration: 0.5 }}
                  className="relative max-lg:!opacity-100"
                >
                  <span
                    className={cn(
                      "absolute top-0 -left-16 hidden size-9 items-center justify-center rounded-full border transition-colors duration-500 lg:flex",
                      active >= index
                        ? "border-glow bg-glow text-ink"
                        : "border-primary-foreground/20 bg-ink text-primary-foreground/50",
                    )}
                  >
                    <step.icon className="size-4" aria-hidden />
                  </span>
                  <p className="text-sm font-semibold tracking-wide text-glow uppercase">{step.kicker}</p>
                  <h3 className="mt-3 text-3xl leading-tight font-semibold tracking-[-0.03em] sm:text-4xl">
                    {step.title}
                  </h3>
                  <p className="mt-4 max-w-md text-lg leading-relaxed text-primary-foreground/60">{step.body}</p>
                </motion.div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

function SceneFrame({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative w-full overflow-hidden rounded-[2rem] border border-primary-foreground/10 bg-gradient-to-br from-primary-foreground/[0.07] to-primary-foreground/[0.01] p-4 shadow-2xl shadow-primary/10 sm:p-8 lg:aspect-square">
      <div
        aria-hidden
        className="absolute inset-0 bg-[radial-gradient(circle_at_30%_20%,color-mix(in_oklab,var(--primary)_25%,transparent),transparent_55%)]"
      />
      <div className="relative h-full">{children}</div>
    </div>
  );
}

function Scene({ step }: { step: number }) {
  if (step === 0) return <ContractsScene />;
  if (step === 1) return <BatchScene />;
  if (step === 2) return <EmissionScene />;
  return <FinanceScene />;
}

const CONTRACTS = [
  { name: "Atlas Consultoria", value: "R$ 2.400,00", due: "Dia 10", index: "IPCA" },
  { name: "Órbita Marketing", value: "R$ 2.750,00", due: "Dia 5", index: "IGP-M" },
  { name: "Nuvem Sete Tecnologia", value: "R$ 3.150,00", due: "Dia 10", index: "INPC" },
  { name: "Rocha & Lima Advogados", value: "R$ 4.200,00", due: "Dia 15", index: "IPCA" },
] as const;

function ContractsScene() {
  return (
    <div className="flex h-full flex-col justify-center gap-3">
      {CONTRACTS.map((contract, index) => (
        <motion.div
          key={contract.name}
          initial={{ opacity: 0, x: -40, rotate: -3 }}
          whileInView={{ opacity: 1, x: index % 2 === 0 ? 0 : 16, rotate: 0 }}
          viewport={{ once: true }}
          transition={{ type: "spring", stiffness: 160, damping: 18, delay: index * 0.1 }}
          className="mr-4 flex items-center gap-3 rounded-2xl bg-card p-3 text-card-foreground shadow-xl shadow-ink/30 sm:gap-4 sm:p-4"
        >
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-accent text-primary">
            <FileTextIcon className="size-5" aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-navy">{contract.name}</p>
            <div className="mt-1 flex flex-wrap gap-1.5 text-[11px]">
              <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-muted-foreground">
                <CalendarDaysIcon className="size-3" aria-hidden />
                {contract.due}
              </span>
              <span className="rounded-full bg-accent px-2 py-0.5 text-primary">Reajuste {contract.index}</span>
            </div>
          </div>
          <span className="text-sm font-semibold text-foreground tabular-nums">{contract.value}</span>
        </motion.div>
      ))}
    </div>
  );
}

function BatchScene() {
  return (
    <div className="flex h-full items-center justify-center pt-8 lg:pt-0">
      <div className="relative w-full max-w-sm">
        {[0, 1, 2].map((layer) => (
          <motion.div
            key={layer}
            aria-hidden
            initial={{ y: -80, opacity: 0, rotate: (layer - 1) * 8 }}
            whileInView={{ y: (layer + 1) * -10, opacity: 1 - layer * 0.25, rotate: 0, scale: 1 - (layer + 1) * 0.05 }}
            viewport={{ once: true }}
            transition={{ type: "spring", stiffness: 120, damping: 16, delay: 0.1 * layer }}
            className="absolute inset-0 rounded-3xl bg-card/80"
          />
        ))}
        <motion.div
          initial={{ y: 40, opacity: 0 }}
          whileInView={{ y: 0, opacity: 1 }}
          viewport={{ once: true }}
          transition={{ type: "spring", stiffness: 120, damping: 16, delay: 0.35 }}
          className="relative rounded-3xl bg-card p-6 text-card-foreground shadow-2xl shadow-ink/40"
        >
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs text-muted-foreground">Lote da competência</p>
              <p className="text-xl font-semibold text-navy">Dezembro/2026</p>
            </div>
            <span className="flex size-11 items-center justify-center rounded-2xl bg-primary text-primary-foreground">
              <LayersIcon className="size-5" aria-hidden />
            </span>
          </div>
          <div className="mt-6 space-y-3 text-sm">
            <div className="flex justify-between">
              <span className="text-muted-foreground">Contratos no lote</span>
              <span className="font-semibold text-foreground">
                <AnimatedNumber value={48} />
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Valor total</span>
              <span className="font-semibold text-foreground">
                R$ <AnimatedNumber value={84320} />,00
              </span>
            </div>
          </div>
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            whileInView={{ opacity: 1, height: "auto" }}
            viewport={{ once: true }}
            transition={{ delay: 0.9, duration: 0.4 }}
            className="mt-4 flex items-start gap-2 overflow-hidden rounded-xl bg-warning-soft p-3 text-xs text-warning"
          >
            <AlertTriangleIcon className="mt-px size-4 shrink-0" aria-hidden />2 contratos já faturados nesta
            competência foram ignorados automaticamente.
          </motion.div>
          <div className="mt-5 flex h-11 items-center justify-center gap-2 rounded-full bg-primary text-sm font-semibold text-primary-foreground">
            Gerar lote e emitir notas
          </div>
        </motion.div>
      </div>
    </div>
  );
}

const LOG = [
  "NFS-e 000482 · Atlas Consultoria",
  "NFS-e 000483 · Órbita Marketing",
  "NFS-e 000484 · Prisma Engenharia",
] as const;

function EmissionScene() {
  return (
    <div className="flex h-full flex-col justify-center gap-5">
      <div className="flex items-end justify-between">
        <div>
          <p className="text-sm text-primary-foreground/60">NFS-e autorizadas</p>
          <p className="text-5xl font-semibold tracking-tight text-mint">
            <AnimatedNumber value={48} />
            <span className="text-primary-foreground/30">/48</span>
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-mint/15 px-3 py-1 text-xs font-medium text-mint">
          <span className="size-1.5 animate-pulse rounded-full bg-mint" />
          Fila automática
        </span>
      </div>
      <div className="grid grid-cols-8 gap-1.5 sm:grid-cols-12 sm:gap-2">
        {Array.from({ length: 48 }, (_, index) => (
          <motion.span
            key={index}
            aria-hidden
            className="aspect-square rounded-md"
            initial={{ backgroundColor: "color-mix(in oklab, var(--primary-foreground) 8%, transparent)", scale: 0.6 }}
            whileInView={{ backgroundColor: "var(--mint)", scale: 1 }}
            viewport={{ once: true }}
            transition={{ delay: 0.2 + index * 0.035, duration: 0.35, ease: EASE_OUT }}
          />
        ))}
      </div>
      <ul className="space-y-2">
        {LOG.map((line, index) => (
          <motion.li
            key={line}
            initial={{ opacity: 0, y: 10 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ delay: 0.6 + index * 0.25 }}
            className="flex items-center justify-between rounded-xl bg-primary-foreground/5 px-4 py-2.5 text-xs text-primary-foreground/75"
          >
            {line}
            <span className="inline-flex items-center gap-1 text-mint">
              <CheckIcon className="size-3.5" aria-hidden /> autorizada
            </span>
          </motion.li>
        ))}
      </ul>
    </div>
  );
}

const BARS = [42, 58, 51, 66, 72, 88] as const;
const MONTHS = ["Jul", "Ago", "Set", "Out", "Nov", "Dez"] as const;

const RECEIVABLES = [
  { name: "Atlas Consultoria", status: "Pago via Pix", tone: "success" },
  { name: "Órbita Marketing", status: "Boleto · vence 05/12", tone: "warning" },
  { name: "Nuvem Sete Tecnologia", status: "Pago via TED", tone: "success" },
] as const;

function FinanceScene() {
  return (
    <div className="flex h-full flex-col justify-center gap-4">
      <div className="rounded-3xl bg-card p-5 text-card-foreground shadow-2xl shadow-ink/40">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-xs text-muted-foreground">Recebido em dezembro</p>
            <p className="text-2xl font-semibold text-navy">
              R$ <AnimatedNumber value={61280} />,00
            </p>
          </div>
          <span className="inline-flex items-center gap-1 rounded-full bg-success-soft px-2.5 py-1 text-xs font-medium text-success">
            <TrendingUpIcon className="size-3.5" aria-hidden /> 73% do lote
          </span>
        </div>
        <div className="mt-5 flex h-28 items-end gap-2.5">
          {BARS.map((height, index) => (
            <div key={MONTHS[index]} className="flex h-full flex-1 flex-col items-center gap-1.5">
              <div className="flex w-full flex-1 items-end">
                <motion.div
                  className={cn(
                    "w-full rounded-t-lg",
                    index === BARS.length - 1 ? "bg-gradient-to-t from-primary to-glow" : "bg-accent",
                  )}
                  initial={{ height: 0 }}
                  whileInView={{ height: `${height}%` }}
                  viewport={{ once: true }}
                  transition={{ type: "spring", stiffness: 90, damping: 14, delay: index * 0.07 }}
                />
              </div>
              <span className="text-[10px] text-muted-foreground">{MONTHS[index]}</span>
            </div>
          ))}
        </div>
      </div>
      <ul className="space-y-2">
        {RECEIVABLES.map((item, index) => (
          <motion.li
            key={item.name}
            initial={{ opacity: 0, x: 30 }}
            whileInView={{ opacity: 1, x: 0 }}
            viewport={{ once: true }}
            transition={{ delay: 0.4 + index * 0.12, ease: EASE_OUT }}
            className="flex items-center justify-between rounded-2xl bg-card/95 px-4 py-3 text-sm text-card-foreground"
          >
            <span className="font-medium text-foreground">{item.name}</span>
            <span
              className={cn(
                "rounded-full px-2.5 py-0.5 text-xs font-medium",
                item.tone === "success" ? "bg-success-soft text-success" : "bg-warning-soft text-warning",
              )}
            >
              {item.status}
            </span>
          </motion.li>
        ))}
      </ul>
    </div>
  );
}
