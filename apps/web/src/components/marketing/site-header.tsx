import { ArrowRightIcon } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";

import { SiteHeaderShell } from "@/components/marketing/site-header-shell";
import { auth } from "@/server/auth";

type Variant = "desktop" | "mobile";

function HeaderActions({
  dashboardHref,
  variant,
}: {
  dashboardHref: string | null;
  variant: Variant;
}) {
  const isMobile = variant === "mobile";

  if (dashboardHref) {
    return (
      <Link
        href={dashboardHref}
        className={
          isMobile
            ? "flex h-12 items-center justify-center gap-2 rounded-full bg-primary text-base font-medium text-primary-foreground"
            : "group inline-flex h-10 items-center gap-1.5 rounded-full bg-primary px-4 text-sm font-medium text-primary-foreground shadow-lg shadow-primary/30 transition-colors hover:bg-glow hover:text-ink"
        }
      >
        Ir para o painel
        <ArrowRightIcon className="size-4 transition-transform group-hover:translate-x-0.5" aria-hidden />
      </Link>
    );
  }

  if (isMobile) {
    return (
      <div className="grid gap-3">
        <Link
          href="/register"
          className="flex h-12 items-center justify-center gap-2 rounded-full bg-primary text-base font-medium text-primary-foreground"
        >
          Começar agora
          <ArrowRightIcon className="size-4" aria-hidden />
        </Link>
        <Link
          href="/login"
          className="flex h-12 items-center justify-center rounded-full border border-primary-foreground/15 text-base font-medium text-primary-foreground"
        >
          Entrar
        </Link>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-1">
      <Link
        href="/login"
        className="rounded-full px-4 py-2 text-sm font-medium text-primary-foreground/75 transition-colors hover:text-primary-foreground"
      >
        Entrar
      </Link>
      <Link
        href="/register"
        className="group inline-flex h-10 items-center gap-1.5 rounded-full bg-primary px-4 text-sm font-medium text-primary-foreground shadow-lg shadow-primary/30 transition-colors hover:bg-glow hover:text-ink"
      >
        Começar agora
        <ArrowRightIcon className="size-4 transition-transform group-hover:translate-x-0.5" aria-hidden />
      </Link>
    </div>
  );
}

async function AuthAwareActions({ variant }: { variant: Variant }) {
  const session = await auth();
  let dashboardHref: string | null = null;

  if (session?.user) {
    dashboardHref =
      session.user.platformRole === "super_admin" && !session.user.isActingAs
        ? "/platform/companies"
        : "/dashboard";
  }

  return <HeaderActions dashboardHref={dashboardHref} variant={variant} />;
}

export function SiteHeader() {
  return (
    <SiteHeaderShell
      actions={
        <Suspense fallback={<HeaderActions dashboardHref={null} variant="desktop" />}>
          <AuthAwareActions variant="desktop" />
        </Suspense>
      }
      mobileActions={
        <Suspense fallback={<HeaderActions dashboardHref={null} variant="mobile" />}>
          <AuthAwareActions variant="mobile" />
        </Suspense>
      }
    />
  );
}
