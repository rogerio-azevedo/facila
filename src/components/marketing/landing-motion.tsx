"use client";

import "lenis/dist/lenis.css";

import Lenis from "lenis";
import { MotionConfig } from "motion/react";
import { useEffect } from "react";

let activeLenis: Lenis | null = null;

/** Pausa/retoma o scroll suave (ex.: menu móvel aberto). */
export function setScrollLocked(locked: boolean) {
  if (locked) activeLenis?.stop();
  else activeLenis?.start();
}

/**
 * Provider de movimento da landing: scroll suave (Lenis) e respeito a
 * `prefers-reduced-motion` para todas as animações do Motion.
 */
export function LandingMotion({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const lenis = new Lenis({
      autoRaf: true,
      lerp: 0.11,
      anchors: { offset: -96 },
    });

    activeLenis = lenis;

    return () => {
      activeLenis = null;
      lenis.destroy();
    };
  }, []);

  return <MotionConfig reducedMotion="user">{children}</MotionConfig>;
}
