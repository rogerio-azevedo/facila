"use client";

import { motion, useScroll, useTransform } from "motion/react";
import { useRef } from "react";

import { Reveal } from "@/components/marketing/motion-primitives";

const ROW_A = ["Sem treinamento", "Sem implantação", "Sem consultoria", "Sem treinamento", "Sem implantação", "Sem consultoria"];
const ROW_B = ["Sem 40 menus", "Sem planilha paralela", "Sem dor de cabeça", "Sem 40 menus", "Sem planilha paralela", "Sem dor de cabeça"];

/** Faixa tipográfica cinética: as linhas correm em sentidos opostos conforme o scroll. */
export function NoErpBand() {
  const ref = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start end", "end start"] });
  const xA = useTransform(scrollYProgress, [0, 1], ["5%", "-40%"]);
  const xB = useTransform(scrollYProgress, [0, 1], ["-40%", "5%"]);
  const rotate = useTransform(scrollYProgress, [0, 1], [-4, 2]);

  return (
    <section
      ref={ref}
      aria-label="Facila não é um ERP complicado"
      className="relative overflow-hidden bg-primary py-24 text-primary-foreground sm:py-32"
    >
      <motion.div style={{ rotate }} aria-hidden className="space-y-2 sm:space-y-4">
        <motion.p
          style={{ x: xA }}
          className="flex gap-8 text-6xl font-semibold tracking-[-0.05em] whitespace-nowrap sm:text-8xl lg:text-9xl"
        >
          {ROW_A.map((item, index) => (
            <span key={`${item}-${index}`} className="flex items-center gap-8">
              {item}
              <span className="text-sky">✦</span>
            </span>
          ))}
        </motion.p>
        <motion.p
          style={{ x: xB }}
          className="flex gap-8 font-display text-6xl tracking-[-0.03em] whitespace-nowrap text-transparent italic [-webkit-text-stroke:1.5px_var(--primary-foreground)] sm:text-8xl lg:text-9xl"
        >
          {ROW_B.map((item, index) => (
            <span key={`${item}-${index}`} className="flex items-center gap-8">
              {item}
              <span className="[-webkit-text-stroke:0] text-sky not-italic">✦</span>
            </span>
          ))}
        </motion.p>
      </motion.div>

      <Reveal className="relative mx-auto mt-16 max-w-3xl px-6 text-center sm:mt-24">
        <p className="text-3xl leading-tight font-semibold tracking-[-0.03em] text-balance sm:text-5xl">
          Se você sabe mandar um e-mail,{" "}
          <span className="font-display font-normal italic">já sabe usar o Facila.</span>
        </p>
        <p className="mx-auto mt-6 max-w-xl text-lg text-primary-foreground/75">
          Nada de ERP inchado. Uma interface limpa, pensada para o empreendedor — não para o
          especialista em sistemas.
        </p>
      </Reveal>
    </section>
  );
}
