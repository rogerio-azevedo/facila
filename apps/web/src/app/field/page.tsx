import { BoxesIcon, ShieldCheckIcon, WrenchIcon } from "lucide-react";
import Link from "next/link";

import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireCompanyContext } from "@/server/dal/context";
import { listStockBalances } from "@/server/dal/stock-balances";
import { listStockLocations } from "@/server/dal/stock-locations";

export default async function FieldHomePage() {
  const ctx = await requireCompanyContext();
  const locations = await listStockLocations();
  const myLocations =
    ctx.role === "technician"
      ? locations
      : locations.filter((l) => l.technicianUserId === ctx.userId);
  const myLocationIds = myLocations.map((l) => l.id);
  const balances =
    myLocationIds.length > 0 ? await listStockBalances({ locationIds: myLocationIds }) : [];

  const totalItemsInVan = balances.reduce((acc, b) => acc + Number(b.quantity), 0);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Meu Dia — Operação em Campo"
        description="Área dedicada do técnico, isolada do módulo financeiro."
      />

      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
              <WrenchIcon className="h-4 w-4 text-primary" />
              Ordens de Serviço do dia
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold text-foreground">0</p>
            <p className="mt-1 text-xs text-muted-foreground">
              O painel de OS em campo entra na Fase 2.
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
              <BoxesIcon className="h-4 w-4 text-navy" />
              Peças na minha viatura
            </CardTitle>
          </CardHeader>
          <CardContent className="flex items-end justify-between">
            <div>
              <p className="text-2xl font-bold text-foreground">
                {totalItemsInVan.toLocaleString("pt-BR")}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                {myLocations.length > 0
                  ? myLocations.map((l) => l.name).join(", ")
                  : "Nenhuma viatura vinculada"}
              </p>
            </div>
            <Button variant="outline" size="sm" asChild>
              <Link href="/inventory">Ver saldo</Link>
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
              <ShieldCheckIcon className="h-4 w-4 text-primary" />
              Acesso seguro de campo
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-sm font-medium text-foreground">Perfil Técnico ativo</p>
            <p className="mt-1 text-xs text-muted-foreground">
              Pronto para sincronização offline-first com o app Expo na Fase 3.
            </p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Próxima evolução: Agenda & Job Diary</CardTitle>
          <CardDescription>
            Na Fase 2, suas Ordens de Serviço atribuídas aparecerão aqui em ordem de rota e SLA, com check-in GPS, checklist dinâmico, QR Code de equipamentos e fechamento por voz.
          </CardDescription>
        </CardHeader>
      </Card>
    </div>
  );
}
