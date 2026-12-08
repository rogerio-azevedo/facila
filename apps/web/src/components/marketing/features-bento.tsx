"use client";

import {
  Building2Icon,
  CheckIcon,
  FileDownIcon,
  FileTextIcon,
  FlaskConicalIcon,
  LockKeyholeIcon,
  RefreshCwIcon,
  SendIcon,
  ShieldCheckIcon,
  TrendingUpIcon,
  UsersIcon,
} from "lucide-react";
import { motion } from "motion/react";
import { useRef } from "react";

import { EASE_OUT, Reveal, WordsReveal } from "@/components/marketing/motion-primitives";
import { cn } from "@/lib/utils";

export function FeaturesBento() {
  return (
    <section id="recursos" className="relative scroll-mt-20 bg-background py-28 sm:py-40">
      <div className="mx-auto max-w-6xl px-6">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <h2 className="max-w-2xl text-4xl leading-[1.02] font-semibold tracking-[-0.04em] text-navy sm:text-6xl">
            <WordsReveal text="Tudo que você precisa." />{" "}
            <WordsReveal
              text="Nada que você não usa."
              delay={0.2}
              wordClassName="font-display font-normal italic tracking-[-0.02em] text-primary"
            />
          </h2>
          <Reveal delay={0.2} className="max-w-sm text-lg text-muted-foreground">
            Sem 40 menus, sem módulos de estoque ou chão de fábrica. Só o que um prestador de serviço
            usa de verdade.
          </Reveal>
        </div>

        <div className="mt-14 grid auto-rows-[minmax(15rem,auto)] gap-4 md:grid-cols-6">
          <BentoCard className="md:col-span-4 md:row-span-2" index={0} dark>
            <EmissionVisual />
            <CardText
              dark
              icon={<SendIcon className="size-5" />}
              title="Emissão automática no Padrão Nacional"
              body="NFS-e enviadas em fila ao ambiente nacional, com status em tempo real e DANFSe gerado na hora. Você confirma o lote — o Facila faz o resto."
            />
          </BentoCard>

          <BentoCard className="md:col-span-2" index={1}>
            <div className="relative flex flex-1 items-center justify-center py-6">
              <span className="absolute size-20 animate-ping rounded-full bg-primary/10 [animation-duration:2.4s]" />
              <span className="relative flex size-16 items-center justify-center rounded-2xl bg-navy text-primary-foreground shadow-xl shadow-navy/30">
                <LockKeyholeIcon className="size-7" aria-hidden />
              </span>
            </div>
            <CardText
              icon={<LockKeyholeIcon className="size-5" />}
              title="Certificado A1 protegido"
              body="Armazenado com criptografia e com aviso antes de vencer."
            />
          </BentoCard>

          <BentoCard className="md:col-span-2" index={2}>
            <ReajusteVisual />
            <CardText
              icon={<TrendingUpIcon className="size-5" />}
              title="Reajuste por índice"
              body="IPCA, IGP-M ou INPC definidos no contrato. Sem planilha paralela."
            />
          </BentoCard>

          <BentoCard className="md:col-span-2" index={3}>
            <div className="flex flex-1 items-center justify-center gap-2 py-6">
              <span className="rounded-xl border border-border bg-background px-3 py-2 text-xs text-muted-foreground line-through">
                NFS-e duplicada
              </span>
              <motion.span
                initial={{ scale: 0, rotate: -30 }}
                whileInView={{ scale: 1, rotate: 0 }}
                viewport={{ once: true }}
                transition={{ type: "spring", stiffness: 300, damping: 14, delay: 0.3 }}
                className="flex size-11 items-center justify-center rounded-full bg-success text-primary-foreground shadow-lg shadow-success/30"
              >
                <ShieldCheckIcon className="size-5" aria-hidden />
              </motion.span>
            </div>
            <CardText icon={<ShieldCheckIcon className="size-5" />} title="Trava anti-duplicidade" body="Contratos já faturados na competência ficam de fora do lote." />
          </BentoCard>

          <BentoCard className="md:col-span-2" index={4}>
            <EnvironmentToggle />
            <CardText
              icon={<FlaskConicalIcon className="size-5" />}
              title="Teste antes de valer"
              body="Valide tudo em homologação e vire para produção quando estiver seguro."
            />
          </BentoCard>

          <BentoCard className="md:col-span-2" index={5}>
            <div className="flex flex-1 items-center justify-center py-6">
              <div className="relative h-20 w-40">
                {["Matriz", "Filial SP", "Filial RJ"].map((label, index) => (
                  <motion.div
                    key={label}
                    initial={{ y: 0, x: 0 }}
                    whileInView={{ y: index * -10, x: index * 14 }}
                    viewport={{ once: true }}
                    transition={{ type: "spring", stiffness: 150, damping: 15, delay: 0.2 + index * 0.1 }}
                    className="absolute inset-x-0 bottom-0 flex h-14 items-center gap-2 rounded-xl border border-border bg-card px-3 text-xs font-medium text-navy shadow-md"
                    style={{ zIndex: 3 - index }}
                  >
                    <Building2Icon className="size-4 text-primary" aria-hidden />
                    {label}
                  </motion.div>
                ))}
              </div>
            </div>
            <CardText icon={<Building2Icon className="size-5" />} title="Vários CNPJs, uma conta" body="Emissores, certificados e perfis fiscais separados no mesmo lugar." />
          </BentoCard>

          <BentoCard className="md:col-span-3" index={6}>
            <div className="flex flex-1 items-center justify-center py-6">
              <div className="flex -space-x-3">
                {["RS", "AL", "MF", "+"].map((initials, index) => (
                  <motion.span
                    key={initials}
                    initial={{ opacity: 0, x: -20 }}
                    whileInView={{ opacity: 1, x: 0 }}
                    viewport={{ once: true }}
                    transition={{ delay: 0.15 * index, ease: EASE_OUT }}
                    className={cn(
                      "flex size-12 items-center justify-center rounded-full border-4 border-card text-sm font-semibold",
                      index === 3 ? "bg-primary text-primary-foreground" : "bg-accent text-navy",
                    )}
                  >
                    {initials}
                  </motion.span>
                ))}
              </div>
            </div>
            <CardText
              icon={<UsersIcon className="size-5" />}
              title="Sua equipe junto"
              body="Convide sócios e o financeiro por e-mail, com papéis definidos."
            />
          </BentoCard>

          <BentoCard className="md:col-span-3" index={7}>
            <div className="flex flex-1 items-center justify-center gap-3 py-6">
              {["PDF", "XML"].map((ext, index) => (
                <motion.span
                  key={ext}
                  whileHover={{ y: -6, rotate: index === 0 ? -4 : 4 }}
                  className="flex h-16 w-14 flex-col items-center justify-center gap-1 rounded-xl border border-border bg-card text-[11px] font-semibold text-navy shadow-md"
                >
                  <FileTextIcon className="size-5 text-primary" aria-hidden />
                  {ext}
                </motion.span>
              ))}
            </div>
            <CardText
              icon={<FileDownIcon className="size-5" />}
              title="DANFSe e XML em um clique"
              body="Para o cliente ou para o contador, sem garimpar portal."
            />
          </BentoCard>
        </div>
      </div>
    </section>
  );
}

function BentoCard({
  children,
  className,
  index,
  dark,
}: {
  children: React.ReactNode;
  className?: string;
  index: number;
  dark?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);

  function handleMove(event: React.PointerEvent<HTMLDivElement>) {
    const node = ref.current;
    if (!node) return;
    const rect = node.getBoundingClientRect();
    node.style.setProperty("--x", `${event.clientX - rect.left}px`);
    node.style.setProperty("--y", `${event.clientY - rect.top}px`);
  }

  return (
    <motion.div
      ref={ref}
      onPointerMove={handleMove}
      initial={{ opacity: 0, y: 40 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-60px" }}
      transition={{ duration: 0.8, delay: (index % 4) * 0.08, ease: EASE_OUT }}
      className={cn(
        "group relative flex flex-col overflow-hidden rounded-[1.75rem] border p-6 transition-shadow duration-500 hover:shadow-2xl sm:p-7",
        dark
          ? "border-primary-foreground/10 bg-navy text-primary-foreground hover:shadow-navy/30"
          : "border-border bg-card hover:shadow-primary/10",
        className,
      )}
    >
      <div
        aria-hidden
        className={cn(
          "pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-500 group-hover:opacity-100",
          dark
            ? "bg-[radial-gradient(420px_circle_at_var(--x)_var(--y),color-mix(in_oklab,var(--glow)_22%,transparent),transparent_45%)]"
            : "bg-[radial-gradient(420px_circle_at_var(--x)_var(--y),color-mix(in_oklab,var(--primary)_12%,transparent),transparent_45%)]",
        )}
      />
      <div className="relative flex flex-1 flex-col">{children}</div>
    </motion.div>
  );
}

function CardText({
  icon,
  title,
  body,
  dark,
}: {
  icon?: React.ReactNode;
  title: string;
  body: string;
  dark?: boolean;
}) {
  return (
    <div className="mt-auto">
      <h3
        className={cn(
          "flex items-center gap-2 text-lg font-semibold tracking-tight",
          dark ? "text-primary-foreground sm:text-2xl" : "text-navy",
        )}
      >
        {icon ? <span className={dark ? "text-glow" : "text-primary"}>{icon}</span> : null}
        {title}
      </h3>
      <p className={cn("mt-2 text-sm leading-relaxed", dark ? "max-w-lg text-primary-foreground/60 sm:text-base" : "text-muted-foreground")}>
        {body}
      </p>
    </div>
  );
}

const PIPELINE_NOTES = ["000482", "000483", "000484", "000485"] as const;

function EmissionVisual() {
  return (
    <div className="relative mb-8 flex flex-1 items-center">
      <div className="grid w-full grid-cols-[auto_1fr_auto] items-center gap-4">
        <div className="flex flex-col items-center gap-2">
          <span className="flex size-14 items-center justify-center rounded-2xl bg-primary-foreground text-navy shadow-lg">
            <FileTextIcon className="size-6" aria-hidden />
          </span>
          <span className="text-xs text-primary-foreground/60">Facila</span>
        </div>

        <div className="relative h-px bg-primary-foreground/15">
          {[0, 1, 2].map((dot) => (
            <motion.span
              key={dot}
              aria-hidden
              className="absolute top-1/2 size-2.5 -translate-y-1/2 rounded-full bg-mint shadow-[0_0_16px] shadow-mint"
              initial={{ left: "0%", opacity: 0 }}
              animate={{ left: ["0%", "100%"], opacity: [0, 1, 1, 0] }}
              transition={{ duration: 2.2, repeat: Infinity, delay: dot * 0.73, ease: "easeInOut" }}
            />
          ))}
        </div>

        <div className="flex flex-col items-center gap-2">
          <span className="flex size-14 items-center justify-center rounded-2xl border border-primary-foreground/20 bg-primary-foreground/10 text-primary-foreground">
            <Building2Icon className="size-6" aria-hidden />
          </span>
          <span className="text-center text-xs text-primary-foreground/60">Ambiente nacional</span>
        </div>
      </div>

      <ul className="absolute inset-x-0 top-full hidden -translate-y-4 gap-2 sm:flex">
        {PIPELINE_NOTES.map((note, index) => (
          <motion.li
            key={note}
            initial={{ opacity: 0, y: 12 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ delay: 0.4 + index * 0.15, ease: EASE_OUT }}
            className="flex items-center gap-1.5 rounded-full bg-mint/15 px-3 py-1 text-xs text-mint"
          >
            <CheckIcon className="size-3" aria-hidden />
            NFS-e {note}
          </motion.li>
        ))}
      </ul>
    </div>
  );
}

function ReajusteVisual() {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 py-6">
      <div className="flex gap-1.5">
        {["IPCA", "IGP-M", "INPC"].map((label, index) => (
          <motion.span
            key={label}
            animate={{ opacity: [0.45, 1, 0.45] }}
            transition={{ duration: 3, repeat: Infinity, delay: index }}
            className="rounded-full bg-accent px-2.5 py-1 text-[11px] font-semibold text-primary"
          >
            {label}
          </motion.span>
        ))}
      </div>
      <div className="flex items-center gap-2 text-sm tabular-nums">
        <span className="text-muted-foreground line-through">R$ 2.400</span>
        <RefreshCwIcon className="size-3.5 text-primary" aria-hidden />
        <span className="font-semibold text-navy">R$ 2.508</span>
      </div>
    </div>
  );
}

function EnvironmentToggle() {
  return (
    <div className="flex flex-1 items-center justify-center py-6">
      <div className="relative flex rounded-full bg-muted p-1 text-xs font-medium">
        <motion.span
          aria-hidden
          className="absolute inset-y-1 left-1 w-[calc(50%-0.25rem)] rounded-full bg-card shadow-md"
          animate={{ x: ["0%", "0%", "100%", "100%", "0%"] }}
          transition={{ duration: 5, repeat: Infinity, times: [0, 0.35, 0.45, 0.85, 0.95], ease: EASE_OUT }}
        />
        <span className="relative z-10 w-28 py-2 text-center text-warning">Homologação</span>
        <span className="relative z-10 w-28 py-2 text-center text-success">Produção</span>
      </div>
    </div>
  );
}
