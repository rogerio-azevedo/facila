"use client";

import { ArrowRightIcon, CheckCircle2Icon, LockKeyholeIcon, PlayIcon, WalletIcon } from "lucide-react";
import { motion, useScroll, useSpring, useTransform } from "motion/react";
import Link from "next/link";
import { useRef } from "react";

import { BatchConsole } from "@/components/marketing/batch-console";
import { EASE_OUT, Magnetic } from "@/components/marketing/motion-primitives";
import { cn } from "@/lib/utils";

const MICRO = ["Sem treinamento", "Sem implantação", "NFS-e Padrão Nacional"] as const;

export function Hero() {
  const ref = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start start", "end start"] });
  const smooth = useSpring(scrollYProgress, { stiffness: 120, damping: 28, mass: 0.3 });

  const rotateX = useTransform(smooth, [0, 0.4], [22, 0]);
  const scale = useTransform(smooth, [0, 0.4], [0.92, 1]);
  const consoleY = useTransform(smooth, [0, 1], [0, -40]);
  const textY = useTransform(smooth, [0, 0.5], [0, -120]);
  const textOpacity = useTransform(smooth, [0, 0.35], [1, 0]);
  const chipLeftY = useTransform(smooth, [0, 1], [0, -70]);
  const chipRightY = useTransform(smooth, [0, 1], [0, -100]);
  const chipBottomY = useTransform(smooth, [0, 1], [0, -40]);

  return (
    <section
      ref={ref}
      id="topo"
      className="relative isolate overflow-hidden bg-ink pt-32 pb-24 text-primary-foreground sm:pt-40 sm:pb-32"
    >
      <HeroBackground />

      <motion.div
        style={{ y: textY, opacity: textOpacity }}
        className="relative mx-auto max-w-5xl px-5 text-center sm:px-6"
      >
        <a
          href="#lote"
          className="group mx-auto inline-flex animate-fade-up items-center gap-2 rounded-full border border-primary-foreground/15 bg-primary-foreground/5 p-1 pr-4 text-xs font-medium whitespace-nowrap text-primary-foreground/80 backdrop-blur transition-colors hover:border-glow/40 hover:text-primary-foreground sm:text-sm"
        >
          <span className="rounded-full bg-primary px-2.5 py-0.5 text-[11px] font-semibold text-primary-foreground">
            Diferencial
          </span>
          <span>
            Faturamento em lote<span className="hidden sm:inline"> com emissão automática</span>
          </span>
          <ArrowRightIcon className="size-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden />
        </a>

        <h1 className="mt-8 text-[2.75rem] leading-[0.98] font-semibold tracking-[-0.045em] text-balance sm:text-7xl lg:text-[5.75rem]">
          <CssWords text="Todas as notas do mês." delay={100} />
          <br />
          <CssWords text="Em um" delay={400} />{" "}
          <CssWords
            text="clique."
            delay={550}
            wordClassName="bg-gradient-to-r from-sky via-glow to-mint bg-clip-text pr-1 font-display font-normal tracking-[-0.02em] text-transparent italic"
          />
        </h1>

        <p
          style={{ animationDelay: "750ms" }}
          className="mx-auto mt-7 max-w-2xl animate-fade-up text-base leading-relaxed text-primary-foreground/65 text-pretty sm:text-xl"
        >
          O Facila gerencia seus contratos, fatura tudo em lote, emite as NFS-e sozinho e organiza o
          financeiro. Você volta a cuidar do que realmente importa —{" "}
          <span className="text-primary-foreground">o seu negócio</span>.
        </p>

        <div
          style={{ animationDelay: "900ms" }}
          className="mt-10 flex animate-fade-up flex-col items-center justify-center gap-3 sm:flex-row"
        >
          <Magnetic>
            <Link
              href="/register"
              className="group relative inline-flex h-14 items-center gap-2 overflow-hidden rounded-full bg-primary px-8 text-base font-semibold text-primary-foreground shadow-[0_10px_40px_-8px] shadow-primary/70 transition-shadow hover:shadow-primary"
            >
              <span
                aria-hidden
                className="absolute inset-0 animate-shimmer bg-[linear-gradient(110deg,transparent_35%,color-mix(in_oklab,var(--primary-foreground)_30%,transparent)_50%,transparent_65%)] bg-[length:200%_100%]"
              />
              <span className="relative">Começar agora</span>
              <ArrowRightIcon className="relative size-4 transition-transform group-hover:translate-x-1" aria-hidden />
            </Link>
          </Magnetic>
          <a
            href="#lote"
            className="group inline-flex h-14 items-center gap-3 rounded-full px-6 text-base font-medium text-primary-foreground/80 transition-colors hover:text-primary-foreground"
          >
            <span className="flex size-9 items-center justify-center rounded-full border border-primary-foreground/20 transition-colors group-hover:border-glow group-hover:bg-glow/10">
              <PlayIcon className="size-3.5 fill-current" aria-hidden />
            </span>
            Ver como funciona
          </a>
        </div>

        <ul
          style={{ animationDelay: "1100ms" }}
          className="mt-8 flex animate-fade-up flex-wrap items-center justify-center gap-x-6 gap-y-2 text-sm text-primary-foreground/55"
        >
          {MICRO.map((item) => (
            <li key={item} className="flex items-center gap-1.5">
              <CheckCircle2Icon className="size-4 text-mint" aria-hidden />
              {item}
            </li>
          ))}
        </ul>
      </motion.div>

      {/* Produto em perspectiva que "endireita" com o scroll */}
      <div
        style={{ animationDelay: "600ms" }}
        className="relative mx-auto mt-16 max-w-6xl animate-rise px-4 [perspective:1800px] sm:mt-20 sm:px-6"
      >
        <p className="sr-only">
          Demonstração animada: 48 contratos faturados em lote, com as NFS-e emitidas e autorizadas
          automaticamente em pouco mais de um minuto.
        </p>
        <motion.div style={{ rotateX, scale, y: consoleY, transformOrigin: "50% 0%" }}>
          <BatchConsole />
        </motion.div>

        {/* Chips posicionados sobre áreas vazias do console (sidebar inferior e rodapé) */}
        <motion.div
          style={{ y: chipLeftY }}
          className="absolute top-[27rem] hidden xl:-left-4 xl:block 2xl:-left-12"
          aria-hidden
        >
          <FloatingChip delay={1.4} icon={<CheckCircle2Icon className="size-4 text-success" />}>
            <span className="font-semibold text-foreground">NFS-e nº 000482</span>
            <span className="text-muted-foreground">autorizada agora</span>
          </FloatingChip>
        </motion.div>
        <motion.div
          style={{ y: chipRightY }}
          className="absolute -bottom-12 hidden xl:-right-4 xl:block 2xl:-right-12"
          aria-hidden
        >
          <FloatingChip delay={1.6} icon={<WalletIcon className="size-4 text-primary" />}>
            <span className="font-semibold text-foreground">R$ 84.320,00</span>
            <span className="text-muted-foreground">em contas a receber</span>
          </FloatingChip>
        </motion.div>
        <motion.div
          style={{ y: chipBottomY }}
          className="absolute bottom-6 hidden xl:-left-6 xl:block 2xl:-left-16"
          aria-hidden
        >
          <FloatingChip delay={1.8} icon={<LockKeyholeIcon className="size-4 text-navy" />}>
            <span className="font-semibold text-foreground">Certificado A1</span>
            <span className="text-muted-foreground">protegido e válido</span>
          </FloatingChip>
        </motion.div>
      </div>
    </section>
  );
}

function FloatingChip({
  children,
  icon,
  delay,
}: {
  children: React.ReactNode;
  icon: React.ReactNode;
  delay: number;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.8, y: 20 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      transition={{ duration: 0.8, delay, ease: EASE_OUT }}
    >
      <div className="flex animate-float items-center gap-3 rounded-2xl border border-border bg-card/95 py-3 pr-5 pl-3 text-xs shadow-2xl shadow-ink/40 backdrop-blur">
        <span className="flex size-9 items-center justify-center rounded-xl bg-accent">{icon}</span>
        <span className="flex flex-col leading-tight">{children}</span>
      </div>
    </motion.div>
  );
}

function HeroBackground() {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
      <div className="absolute -top-40 left-1/2 size-[58rem] -translate-x-1/2 animate-aurora rounded-full bg-primary/35 blur-[140px]" />
      <div className="absolute top-20 -left-40 size-[34rem] animate-aurora-slow rounded-full bg-glow/20 blur-[120px]" />
      <div className="absolute top-60 -right-40 size-[30rem] animate-aurora rounded-full bg-mint/10 blur-[120px]" />
      <div className="absolute inset-0 bg-[linear-gradient(to_right,color-mix(in_oklab,var(--primary-foreground)_7%,transparent)_1px,transparent_1px),linear-gradient(to_bottom,color-mix(in_oklab,var(--primary-foreground)_7%,transparent)_1px,transparent_1px)] [mask-image:radial-gradient(ellipse_70%_55%_at_50%_0%,black_20%,transparent_75%)] bg-[size:72px_72px]" />
      <div className="absolute inset-x-0 bottom-0 h-64 bg-gradient-to-b from-transparent to-ink" />
    </div>
  );
}

/** Revelação palavra a palavra em CSS puro: visível já no primeiro paint, sem esperar hidratação. */
function CssWords({
  text,
  delay = 0,
  wordClassName,
}: {
  text: string;
  delay?: number;
  wordClassName?: string;
}) {
  const words = text.split(" ");
  return (
    <>
      {words.map((word, index) => (
        <span key={`${word}-${index}`}>
          <span className="-mb-[0.14em] inline-block overflow-hidden pr-[0.04em] pb-[0.14em] align-bottom">
            <span
              className={cn("inline-block animate-word-up", wordClassName)}
              style={{ animationDelay: `${delay + index * 60}ms` }}
            >
              {word}
            </span>
          </span>
          {index < words.length - 1 ? " " : null}
        </span>
      ))}
    </>
  );
}
