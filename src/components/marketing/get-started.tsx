"use client";

import { FileKey2Icon, LayersIcon, UserPlusIcon } from "lucide-react";
import { motion } from "motion/react";

import { EASE_OUT, Reveal, WordsReveal } from "@/components/marketing/motion-primitives";

const STEPS = [
  {
    icon: UserPlusIcon,
    title: "Crie sua conta",
    body: "Cadastro rápido, sem contrato de implantação e sem ligação de vendedor.",
  },
  {
    icon: FileKey2Icon,
    title: "Envie o certificado A1",
    body: "Cadastre o CNPJ emissor, o perfil fiscal do serviço e pronto: está configurado.",
  },
  {
    icon: LayersIcon,
    title: "Fature o mês em lote",
    body: "Cadastre seus contratos e, no dia do faturamento, emita tudo de uma vez.",
  },
] as const;

export function GetStarted() {
  return (
    <section className="relative bg-background pb-28 sm:pb-40">
      <div className="mx-auto max-w-6xl px-6">
        <div className="mx-auto max-w-3xl text-center">
          <h2 className="text-balance text-4xl leading-[1.02] font-semibold tracking-[-0.04em] text-navy sm:text-6xl">
            <WordsReveal text="Comece hoje." />{" "}
            <WordsReveal
              text="Fature amanhã."
              delay={0.2}
              wordClassName="font-display font-normal italic tracking-[-0.02em] text-primary"
            />
          </h2>
          <Reveal delay={0.2}>
            <p className="mt-5 text-lg text-muted-foreground">
              Três passos entre você e o seu primeiro faturamento em lote.
            </p>
          </Reveal>
        </div>

        <div className="relative mt-16 grid gap-10 md:grid-cols-3 md:gap-8">
          <div aria-hidden className="absolute top-8 right-[16%] left-[16%] hidden h-px bg-border md:block">
            <motion.div
              className="h-full origin-left bg-gradient-to-r from-primary via-glow to-mint"
              initial={{ scaleX: 0 }}
              whileInView={{ scaleX: 1 }}
              viewport={{ once: true, margin: "-80px" }}
              transition={{ duration: 1.6, ease: EASE_OUT, delay: 0.2 }}
            />
          </div>

          {STEPS.map((step, index) => (
            <motion.div
              key={step.title}
              initial={{ opacity: 0, y: 30 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: "-80px" }}
              transition={{ duration: 0.8, delay: 0.25 + index * 0.25, ease: EASE_OUT }}
              className="relative flex flex-col items-center text-center"
            >
              <motion.span
                initial={{ scale: 0.5 }}
                whileInView={{ scale: 1 }}
                viewport={{ once: true }}
                transition={{ type: "spring", stiffness: 260, damping: 14, delay: 0.35 + index * 0.25 }}
                className="relative flex size-16 items-center justify-center rounded-2xl bg-navy text-primary-foreground shadow-xl shadow-navy/25"
              >
                <step.icon className="size-7" aria-hidden />
                <span className="absolute -top-2 -right-2 flex size-6 items-center justify-center rounded-full bg-primary text-[11px] font-bold">
                  {index + 1}
                </span>
              </motion.span>
              <h3 className="mt-6 text-xl font-semibold tracking-tight text-navy">{step.title}</h3>
              <p className="mt-2 max-w-xs text-muted-foreground">{step.body}</p>
            </motion.div>
          ))}
        </div>
      </div>
    </section>
  );
}
