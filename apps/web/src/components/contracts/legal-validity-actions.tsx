"use client";

import { useState } from "react";
import { CopyIcon, PrinterIcon } from "lucide-react";

import { Button } from "@/components/ui/button";

export function LegalValidityActions({ variant = "header" }: { variant?: "header" | "footer" }) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      // ignore clipboard fallback
    }
  }

  if (variant === "footer") {
    return (
      <Button type="button" size="sm" variant="outline" onClick={() => window.print()}>
        <PrinterIcon className="size-3.5 text-primary" />
        Imprimir / Salvar em PDF
      </Button>
    );
  }

  return (
    <>
      <Button
        type="button"
        size="sm"
        onClick={() => window.print()}
        className="bg-primary text-primary-foreground hover:bg-primary/90"
      >
        <PrinterIcon className="size-4" />
        Imprimir / Salvar em PDF
      </Button>
      <Button
        type="button"
        size="sm"
        variant="outline"
        onClick={() => void handleCopy()}
        className="border-primary-foreground/30 bg-transparent text-primary-foreground hover:bg-primary-foreground/10 hover:text-primary-foreground"
      >
        <CopyIcon className="size-4" />
        {copied ? "Link copiado!" : "Copiar Link"}
      </Button>
    </>
  );
}
