import Link from "next/link";
import { ShieldAlertIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getCurrentContext } from "@/server/dal/context";

export default async function ForbiddenPage() {
  const ctx = await getCurrentContext();

  const homeHref =
    !ctx
      ? "/login"
      : ctx.kind === "platform"
        ? "/platform/companies"
        : ctx.role === "sales"
          ? "/crm"
          : ctx.role === "technician"
            ? "/field"
            : "/dashboard";

  const homeLabel =
    !ctx
      ? "Ir para o login"
      : ctx.kind === "platform"
        ? "Voltar para Plataforma"
        : ctx.role === "sales"
          ? "Voltar para o CRM"
          : ctx.role === "technician"
            ? "Voltar para Meu Dia"
            : "Voltar para o Dashboard";

  return (
    <div className="flex min-h-[60vh] items-center justify-center p-4">
      <Card className="w-full max-w-md border-destructive/25 shadow-sm">
        <CardHeader className="space-y-3 text-center">
          <div className="mx-auto flex size-12 items-center justify-center rounded-full bg-destructive/10 text-destructive">
            <ShieldAlertIcon className="size-6" aria-hidden="true" />
          </div>
          <div className="space-y-1">
            <p className="font-mono text-xs font-semibold tracking-wider text-destructive uppercase">
              Erro 403
            </p>
            <CardTitle className="text-xl text-navy">Acesso negado</CardTitle>
            <CardDescription>
              Seu perfil atual não tem permissão para visualizar ou operar este módulo. Caso precise
              de acesso, solicite a um administrador da empresa.
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent className="flex justify-center pt-1">
          <Button asChild>
            <Link href={homeHref}>{homeLabel}</Link>
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
