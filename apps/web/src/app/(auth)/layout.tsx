import Link from "next/link";

import { FacilaLogo } from "@/components/brand/facila-logo";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-6 bg-background p-6">
      <Link
        href="/"
        aria-label="Voltar para a página inicial do Facila"
        className="transition-opacity hover:opacity-85"
      >
        <FacilaLogo className="h-8 w-auto" />
      </Link>
      {children}
    </div>
  );
}
