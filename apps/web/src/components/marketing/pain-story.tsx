"use client";

import { motion, useScroll, useTransform, type MotionValue } from "motion/react";
import { useRef } from "react";

import { Reveal, WordsReveal } from "@/components/marketing/motion-primitives";
import { cn } from "@/lib/utils";

/** Palavras entre *asteriscos* ganham destaque de cor. */
const STORY =
  "Todo mês é a mesma maratona. O dia do faturamento chega, você abre o *emissor* *do* *governo* e recomeça do zero: cliente por cliente, campo por campo, *nota* *por* *nota.* Uma tarde inteira que deveria ser do seu negócio.";

const TOKENS = STORY.split(" ").map((raw) => {
  const accent = raw.startsWith("*") && raw.endsWith("*");
  return { word: accent ? raw.slice(1, -1) : raw, accent };
});

export function PainStory() {
  const ref = useRef<HTMLParagraphElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start 0.85", "end 0.45"] });

  return (
    <section className="relative overflow-hidden bg-background pt-28 pb-20 sm:pt-40 sm:pb-28">
      <div
        aria-hidden
        className="absolute inset-x-0 top-0 h-40 bg-gradient-to-b from-ink to-transparent opacity-[0.06]"
      />
      <div className="mx-auto max-w-6xl px-6">
        <Reveal>
          <span className="inline-flex items-center gap-2 rounded-full bg-destructive/10 px-3 py-1 text-xs font-semibold tracking-wide text-destructive uppercase">
            <span className="size-1.5 animate-pulse rounded-full bg-destructive" />
            Dia de faturar
          </span>
        </Reveal>

        <p className="sr-only">{STORY.replaceAll("*", "")}</p>
        <p
          ref={ref}
          aria-hidden
          className="mt-8 max-w-5xl text-[1.75rem] leading-[1.2] font-semibold tracking-[-0.03em] text-navy sm:text-5xl sm:leading-[1.12]"
        >
          {TOKENS.map((token, index) => (
            <Word
              key={`${token.word}-${index}`}
              progress={scrollYProgress}
              range={[index / TOKENS.length, (index + 1) / TOKENS.length]}
              accent={token.accent}
            >
              {token.word}
            </Word>
          ))}
        </p>

        <div className="mt-16 flex flex-col gap-6 sm:mt-24 sm:flex-row sm:items-end sm:justify-between">
          <h2 className="text-5xl leading-none font-semibold tracking-[-0.045em] text-foreground sm:text-7xl">
            <WordsReveal text="Dá pra ser" />{" "}
            <WordsReveal
              text="diferente."
              delay={0.2}
              wordClassName="font-display font-normal italic tracking-[-0.02em] text-primary"
            />
          </h2>
          <Reveal delay={0.3} className="max-w-sm text-lg text-muted-foreground">
            O emissor gratuito resolve uma nota. O Facila resolve o seu mês inteiro — de uma vez.
          </Reveal>
        </div>
      </div>
    </section>
  );
}

function Word({
  children,
  progress,
  range,
  accent,
}: {
  children: string;
  progress: MotionValue<number>;
  range: [number, number];
  accent: boolean;
}) {
  const opacity = useTransform(progress, range, [0.14, 1]);
  const blur = useTransform(progress, range, ["blur(4px)", "blur(0px)"]);

  return (
    <>
      <motion.span style={{ opacity, filter: blur }} className={cn(accent && "text-primary")}>
        {children}
      </motion.span>{" "}
    </>
  );
}
