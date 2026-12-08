"use client";

import { ArrowRightIcon } from "lucide-react";
import { motion, useScroll, useTransform } from "motion/react";
import Link from "next/link";
import { useRef } from "react";

import { FacilaSymbolWhite } from "@/components/brand/facila-logo";
import { Magnetic, Reveal, WordsReveal } from "@/components/marketing/motion-primitives";

export function FinalCta() {
  const ref = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start end", "end end"] });
  const scale = useTransform(scrollYProgress, [0, 1], [0.6, 1]);
  const rotate = useTransform(scrollYProgress, [0, 1], [-30, 0]);
  const radius = useTransform(scrollYProgress, [0, 0.6], ["4rem", "2.5rem"]);

  return (
    <section ref={ref} className="bg-background px-3 pb-3 sm:px-4 sm:pb-4">
      <motion.div
        style={{ borderRadius: radius }}
        className="relative isolate overflow-hidden bg-ink px-6 py-28 text-center text-primary-foreground sm:py-40"
      >
        <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
          <div className="absolute top-1/2 left-1/2 size-[44rem] -translate-x-1/2 -translate-y-1/2 animate-spin-slow rounded-full bg-[conic-gradient(from_0deg,var(--primary),var(--mint),var(--glow),var(--primary))] opacity-30 blur-[110px]" />
          <div className="absolute inset-0 bg-[linear-gradient(to_right,color-mix(in_oklab,var(--primary-foreground)_6%,transparent)_1px,transparent_1px),linear-gradient(to_bottom,color-mix(in_oklab,var(--primary-foreground)_6%,transparent)_1px,transparent_1px)] [mask-image:radial-gradient(ellipse_50%_50%_at_50%_50%,black,transparent)] bg-[size:56px_56px]" />
        </div>

        <motion.div style={{ scale, rotate }} className="mx-auto w-fit">
          <div className="relative">
            <div aria-hidden className="absolute inset-0 rounded-[1.6rem] bg-glow/50 blur-2xl" />
            <FacilaSymbolWhite className="relative size-20 drop-shadow-2xl sm:size-24" />
          </div>
        </motion.div>

        <h2 className="mx-auto mt-10 max-w-4xl text-4xl leading-[1.02] font-semibold tracking-[-0.045em] text-balance sm:text-7xl">
          <WordsReveal text="Seu próximo faturamento pode levar" />{" "}
          <WordsReveal
            text="dois minutos."
            delay={0.35}
            wordClassName="bg-gradient-to-r from-sky via-glow to-mint bg-clip-text pr-1 font-display font-normal italic tracking-[-0.02em] text-transparent"
          />
        </h2>

        <Reveal delay={0.3}>
          <p className="mx-auto mt-6 max-w-xl text-lg text-balance text-primary-foreground/65">
            Deixe a burocracia com o Facila e volte a fazer o que você faz de melhor.
          </p>
          <div className="mt-10 flex flex-col items-center justify-center gap-4 sm:flex-row">
            <Magnetic>
              <Link
                href="/register"
                className="group inline-flex h-14 items-center gap-2 rounded-full bg-primary-foreground px-8 text-base font-semibold text-navy shadow-[0_10px_50px_-10px] shadow-glow transition-colors hover:bg-sky"
              >
                Criar minha conta
                <ArrowRightIcon className="size-4 transition-transform group-hover:translate-x-1" aria-hidden />
              </Link>
            </Magnetic>
            <Link
              href="/login"
              className="inline-flex h-14 items-center rounded-full px-6 text-base font-medium text-primary-foreground/75 transition-colors hover:text-primary-foreground"
            >
              Já tenho conta
            </Link>
          </div>
        </Reveal>
      </motion.div>
    </section>
  );
}
