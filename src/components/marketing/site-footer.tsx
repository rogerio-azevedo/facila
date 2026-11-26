import Link from "next/link";

import { FacilaLogo } from "@/components/brand/facila-logo";

const COLUMNS = [
  {
    title: "Produto",
    links: [
      { href: "#comparativo", label: "Por que o Facila" },
      { href: "#lote", label: "Faturamento em lote" },
      { href: "#recursos", label: "Recursos" },
      { href: "#faq", label: "Dúvidas" },
    ],
  },
  {
    title: "Conta",
    links: [
      { href: "/register", label: "Criar conta" },
      { href: "/login", label: "Entrar" },
    ],
  },
] as const;

export function SiteFooter() {
  return (
    <footer className="bg-background">
      <div className="mx-auto grid max-w-6xl gap-12 px-6 py-16 md:grid-cols-[2fr_1fr_1fr]">
        <div>
          <FacilaLogo className="h-8 w-auto" />
          <p className="mt-4 max-w-xs text-sm text-muted-foreground">
            Contratos, faturamento em lote, NFS-e automática e financeiro. Simples do jeito que deveria ser.
          </p>
        </div>
        {COLUMNS.map((column) => (
          <div key={column.title}>
            <p className="text-sm font-semibold text-navy">{column.title}</p>
            <ul className="mt-4 space-y-3">
              {column.links.map((link) => (
                <li key={link.href}>
                  {link.href.startsWith("#") ? (
                    <a href={link.href} className="text-sm text-muted-foreground transition-colors hover:text-primary">
                      {link.label}
                    </a>
                  ) : (
                    <Link href={link.href} className="text-sm text-muted-foreground transition-colors hover:text-primary">
                      {link.label}
                    </Link>
                  )}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="border-t border-border">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-2 px-6 py-6 text-xs text-muted-foreground sm:flex-row">
          <p>© {new Date().getFullYear()} Facila. Todos os direitos reservados.</p>
          <p>Feito para quem empreende.</p>
        </div>
      </div>
    </footer>
  );
}
