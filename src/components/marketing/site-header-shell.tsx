"use client";

import { MenuIcon, XIcon } from "lucide-react";
import {
  AnimatePresence,
  motion,
  useMotionValueEvent,
  useScroll,
  useSpring,
} from "motion/react";
import Link from "next/link";
import { useEffect, useState } from "react";

import { FacilaLogoWhite } from "@/components/brand/facila-logo";
import { setScrollLocked } from "@/components/marketing/landing-motion";
import { EASE_OUT } from "@/components/marketing/motion-primitives";
import { cn } from "@/lib/utils";

const NAV_ITEMS = [
  { href: "#comparativo", label: "Por que o Facila" },
  { href: "#lote", label: "Faturamento em lote" },
  { href: "#recursos", label: "Recursos" },
  { href: "#faq", label: "Dúvidas" },
] as const;

type SiteHeaderShellProps = {
  actions: React.ReactNode;
  mobileActions: React.ReactNode;
};

export function SiteHeaderShell({ actions, mobileActions }: SiteHeaderShellProps) {
  const { scrollY, scrollYProgress } = useScroll();
  const progress = useSpring(scrollYProgress, { stiffness: 140, damping: 30, restDelta: 0.001 });
  const [scrolled, setScrolled] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [open, setOpen] = useState(false);
  const [hovered, setHovered] = useState<string | null>(null);

  // Trava o scroll da página enquanto o menu móvel está aberto.
  useEffect(() => {
    if (!open) return;
    const root = document.documentElement;
    const previous = root.style.overflow;
    root.style.overflow = "hidden";
    setScrollLocked(true);
    return () => {
      root.style.overflow = previous;
      setScrollLocked(false);
    };
  }, [open]);

  useMotionValueEvent(scrollY, "change", (latest) => {
    const previous = scrollY.getPrevious() ?? 0;
    setScrolled(latest > 24);
    setHidden(latest > previous && latest > 480);
  });

  return (
    <>
      <motion.div
        aria-hidden
        className="fixed inset-x-0 top-0 z-[60] h-0.5 origin-left bg-gradient-to-r from-primary via-glow to-mint"
        style={{ scaleX: progress }}
      />

      <AnimatePresence>
        {open ? (
          <motion.div
            key="scrim"
            aria-hidden
            onClick={() => setOpen(false)}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-40 bg-ink/60 backdrop-blur-sm md:hidden"
          />
        ) : null}
      </AnimatePresence>

      <motion.header
        className="fixed inset-x-0 top-0 z-50 px-3 pt-3 sm:px-6 sm:pt-4"
        animate={{ y: hidden && !open ? -170 : 0 }}
        transition={{ duration: 0.45, ease: EASE_OUT }}
      >
        <div
          className={cn(
            "mx-auto flex h-14 max-w-6xl items-center justify-between gap-4 rounded-full border pr-2 pl-5 transition-[background-color,border-color,box-shadow,backdrop-filter] duration-500",
            scrolled || open
              ? "border-primary-foreground/10 bg-ink/75 shadow-2xl shadow-ink/40 backdrop-blur-xl"
              : "border-transparent bg-transparent",
          )}
        >
          <Link
            href="/"
            aria-label="Facila — Página inicial"
            className="shrink-0 transition-opacity hover:opacity-85"
          >
            <FacilaLogoWhite className="h-6 w-auto sm:h-7" />
          </Link>

          <nav
            aria-label="Navegação principal"
            className="hidden items-center md:flex"
            onMouseLeave={() => setHovered(null)}
          >
            {NAV_ITEMS.map((item) => (
              <a
                key={item.href}
                href={item.href}
                onMouseEnter={() => setHovered(item.href)}
                className="relative rounded-full px-4 py-2 text-sm font-medium text-primary-foreground/70 transition-colors hover:text-primary-foreground"
              >
                {hovered === item.href ? (
                  <motion.span
                    layoutId="nav-hover"
                    className="absolute inset-0 -z-0 rounded-full bg-primary-foreground/10"
                    transition={{ type: "spring", stiffness: 380, damping: 30 }}
                  />
                ) : null}
                <span className="relative">{item.label}</span>
              </a>
            ))}
          </nav>

          <div className="hidden md:block">{actions}</div>

          <button
            type="button"
            className="inline-flex size-10 items-center justify-center rounded-full text-primary-foreground transition-colors hover:bg-primary-foreground/10 md:hidden"
            aria-label={open ? "Fechar menu" : "Abrir menu"}
            aria-expanded={open}
            onClick={() => setOpen((value) => !value)}
          >
            {open ? <XIcon className="size-5" /> : <MenuIcon className="size-5" />}
          </button>
        </div>

        <AnimatePresence>
          {open ? (
            <motion.div
              key="mobile-menu"
              initial={{ opacity: 0, y: -12, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -12, scale: 0.98 }}
              transition={{ duration: 0.3, ease: EASE_OUT }}
              className="mx-auto mt-2 max-w-6xl rounded-[1.75rem] border border-primary-foreground/10 bg-ink/90 p-4 shadow-2xl backdrop-blur-xl md:hidden"
            >
              <nav aria-label="Navegação móvel" className="grid">
                {NAV_ITEMS.map((item, index) => (
                  <motion.a
                    key={item.href}
                    href={item.href}
                    onClick={() => setOpen(false)}
                    initial={{ opacity: 0, x: -10 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: 0.05 * index + 0.05, ease: EASE_OUT }}
                    className="rounded-2xl px-4 py-3.5 text-lg font-medium text-primary-foreground/85 hover:bg-primary-foreground/5"
                  >
                    {item.label}
                  </motion.a>
                ))}
              </nav>
              <div className="mt-3 border-t border-primary-foreground/10 pt-4">{mobileActions}</div>
            </motion.div>
          ) : null}
        </AnimatePresence>
      </motion.header>
    </>
  );
}
