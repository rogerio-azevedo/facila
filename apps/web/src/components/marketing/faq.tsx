"use client";

import { PlusIcon } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";

import { FAQ_ITEMS } from "@/components/marketing/faq-data";
import { EASE_OUT, Reveal, WordsReveal } from "@/components/marketing/motion-primitives";
import { cn } from "@/lib/utils";

export function Faq() {
  const [open, setOpen] = useState<number | null>(0);

  return (
    <section id="faq" className="relative scroll-mt-20 bg-background pb-28 sm:pb-40">
      <div className="mx-auto grid max-w-6xl gap-12 px-6 lg:grid-cols-5">
        <div className="lg:col-span-2">
          <h2 className="text-4xl leading-[1.02] font-semibold tracking-[-0.04em] text-navy sm:text-6xl">
            <WordsReveal text="Ficou alguma" />{" "}
            <WordsReveal
              text="dúvida?"
              delay={0.15}
              wordClassName="font-display font-normal italic tracking-[-0.02em] text-primary"
            />
          </h2>
          <Reveal delay={0.2}>
            <p className="mt-5 max-w-sm text-lg text-muted-foreground">
              As perguntas que todo empreendedor faz antes de largar o emissor gratuito.
            </p>
          </Reveal>
        </div>

        <Reveal delay={0.1} className="lg:col-span-3">
          <ul className="divide-y divide-border border-y border-border">
            {FAQ_ITEMS.map((item, index) => {
              const isOpen = open === index;
              const panelId = `faq-panel-${index}`;
              return (
                <li key={item.question}>
                  <h3>
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      aria-controls={panelId}
                      onClick={() => setOpen(isOpen ? null : index)}
                      className="group flex w-full items-center justify-between gap-6 py-6 text-left"
                    >
                      <span
                        className={cn(
                          "text-lg font-medium tracking-tight transition-colors sm:text-xl",
                          isOpen ? "text-primary" : "text-navy group-hover:text-primary",
                        )}
                      >
                        {item.question}
                      </span>
                      <motion.span
                        animate={{ rotate: isOpen ? 45 : 0 }}
                        transition={{ duration: 0.3, ease: EASE_OUT }}
                        className={cn(
                          "flex size-9 shrink-0 items-center justify-center rounded-full border transition-colors",
                          isOpen
                            ? "border-primary bg-primary text-primary-foreground"
                            : "border-border text-navy group-hover:border-primary",
                        )}
                      >
                        <PlusIcon className="size-4" aria-hidden />
                      </motion.span>
                    </button>
                  </h3>
                  <AnimatePresence initial={false}>
                    {isOpen ? (
                      <motion.div
                        id={panelId}
                        key="panel"
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: "auto", opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        transition={{ duration: 0.4, ease: EASE_OUT }}
                        className="overflow-hidden"
                      >
                        <p className="max-w-2xl pb-6 leading-relaxed text-muted-foreground">{item.answer}</p>
                      </motion.div>
                    ) : null}
                  </AnimatePresence>
                </li>
              );
            })}
          </ul>
        </Reveal>
      </div>
    </section>
  );
}
