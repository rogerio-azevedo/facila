"use client";

import type { CompanyRole } from "@facila/shared";
import { AlertTriangleIcon, ArrowRightIcon, Building2Icon, LogOutIcon } from "lucide-react";
import { useState } from "react";

import { logoutAction } from "@/actions/auth";
import { switchCompanyAction } from "@/actions/companies";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { companyRoleLabels } from "@/schemas/company-members";

type ActiveCompanyOption = {
  companyId: string;
  companyName: string;
  role: CompanyRole;
};

type SelectCompanyPanelProps = {
  userName: string;
  userEmail: string;
  suspendedCompanyName: string | null;
  activeCompanies: ActiveCompanyOption[];
};

export function SelectCompanyPanel({
  userName,
  userEmail,
  suspendedCompanyName,
  activeCompanies,
}: SelectCompanyPanelProps) {
  const [selectingId, setSelectingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleSelect(companyId: string) {
    setError(null);
    setSelectingId(companyId);
    try {
      await switchCompanyAction(companyId);
    } catch {
      setError("Não foi possível alternar para a empresa selecionada.");
      setSelectingId(null);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-muted/30 p-4">
      <Card className="w-full max-w-lg shadow-sm">
        <CardHeader className="space-y-2">
          <p className="text-xs font-medium text-muted-foreground">
            {userName} · {userEmail}
          </p>
          <CardTitle className="text-xl text-navy">
            {suspendedCompanyName ? "Acesso suspenso nesta empresa" : "Selecionar empresa ativa"}
          </CardTitle>
          <CardDescription>
            {suspendedCompanyName
              ? `Seu acesso à empresa "${suspendedCompanyName}" foi suspenso ou revogado por um administrador.`
              : "Escolha abaixo em qual empresa deseja operar agora."}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {suspendedCompanyName ? (
            <div className="flex items-start gap-2.5 rounded-lg border border-warning/40 bg-warning-soft p-3 text-xs text-warning">
              <AlertTriangleIcon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <p>
                Por segurança, o sistema não alterna automaticamente entre empresas quando um acesso
                é suspenso. Selecione manualmente outra empresa ativa abaixo ou encerre sua sessão.
              </p>
            </div>
          ) : null}

          {error ? (
            <p className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs font-medium text-destructive">
              {error}
            </p>
          ) : null}

          {activeCompanies.length > 0 ? (
            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Outras empresas ativas disponíveis ({activeCompanies.length})
              </p>
              <div className="space-y-2">
                {activeCompanies.map((item) => (
                  <div
                    key={item.companyId}
                    className="flex items-center justify-between gap-3 rounded-lg border bg-card p-3"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <div className="flex size-9 shrink-0 items-center justify-center rounded-md bg-accent text-primary">
                        <Building2Icon className="size-4" aria-hidden="true" />
                      </div>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-foreground">
                          {item.companyName}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          Perfil: {companyRoleLabels[item.role]}
                        </p>
                      </div>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      disabled={Boolean(selectingId)}
                      onClick={() => handleSelect(item.companyId)}
                      className="shrink-0 gap-1.5"
                    >
                      {selectingId === item.companyId ? "Entrando..." : "Entrar"}
                      <ArrowRightIcon className="size-3.5" aria-hidden="true" />
                    </Button>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="rounded-lg border border-destructive/25 bg-destructive/5 p-4 text-sm text-foreground">
              Sua conta não possui nenhuma empresa ativa no momento. Solicite a reativação ou um
              novo convite ao administrador da empresa.
            </div>
          )}

          <div className="flex justify-end border-t pt-3">
            <form action={logoutAction}>
              <Button type="submit" variant="outline" size="sm" className="gap-1.5">
                <LogOutIcon className="size-4" aria-hidden="true" />
                Sair da conta
              </Button>
            </form>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
