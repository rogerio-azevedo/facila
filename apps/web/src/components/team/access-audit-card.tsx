"use client";

import { HistoryIcon, ShieldAlertIcon } from "lucide-react";

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { companyAccessEventLabels } from "@/schemas/company-access-events";
import { companyRoleLabels } from "@/schemas/company-members";
import type { CompanyAccessEventItem } from "@/server/dal/company-access-events";

type AccessAuditCardProps = {
  events: CompanyAccessEventItem[];
};

function formatRoleValue(val: unknown): string {
  if (typeof val === "string" && val in companyRoleLabels) {
    return companyRoleLabels[val as keyof typeof companyRoleLabels];
  }
  return typeof val === "string" ? val : "—";
}

function summarizeEventDelta(event: CompanyAccessEventItem): string {
  const before = event.beforeSnapshot ?? {};
  const after = event.afterSnapshot ?? {};

  switch (event.eventType) {
    case "invitation_created":
      return `Perfil: ${formatRoleValue(after.role)}`;
    case "invitation_resent":
      return `Perfil: ${formatRoleValue(after.role)} · Reenvio #${String(after.resentCount ?? 1)}`;
    case "invitation_revoked":
      return `Convite (${formatRoleValue(before.role)}) revogado`;
    case "invitation_accepted":
      return `Ingressou como ${formatRoleValue(after.role)}${after.isNewUser ? " (conta nova)" : " (conta existente)"}`;
    case "member_role_changed":
      return `${formatRoleValue(before.role)} → ${formatRoleValue(after.role)}`;
    case "member_suspended":
      return after.reason
        ? `Motivo: ${String(after.reason)}`
        : "Acesso Web e Mobile suspenso na empresa";
    case "member_reactivated":
      return `Vínculo reativado (${formatRoleValue(after.role)})`;
    case "member_removed":
      return `Vínculo removido (${formatRoleValue(before.role)})`;
    case "member_operational_updated":
      return "Telefone, campo ou custo/hora atualizado";
    case "password_reset_requested":
      return "Link de recuperação enviado ao e-mail verificado do titular";
    case "password_changed":
      return "Senha atualizada pelo titular (sessões anteriores invalidadas)";
    default:
      return "—";
  }
}

export function AccessAuditCard({ events }: AccessAuditCardProps) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <HistoryIcon className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
          Auditoria de acessos ({events.length})
        </CardTitle>
        <CardDescription>
          Registro imutável de convites, trocas de perfil, suspensões, reativações e recuperações de
          credenciais nesta empresa.
        </CardDescription>
      </CardHeader>
      <CardContent className="p-0">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Data</TableHead>
              <TableHead>Evento</TableHead>
              <TableHead>Alvo</TableHead>
              <TableHead>Detalhes</TableHead>
              <TableHead>Responsável</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {events.length === 0 ? (
              <TableRow>
                <TableCell colSpan={5} className="py-8 text-center text-sm text-muted-foreground">
                  Nenhum evento de acesso registrado ainda.
                </TableCell>
              </TableRow>
            ) : (
              events.map((event) => (
                <TableRow key={event.id}>
                  <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                    {new Intl.DateTimeFormat("pt-BR", {
                      dateStyle: "short",
                      timeStyle: "short",
                    }).format(new Date(event.createdAt))}
                  </TableCell>
                  <TableCell>
                    <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-foreground">
                      {companyAccessEventLabels[event.eventType] ?? event.eventType}
                    </span>
                  </TableCell>
                  <TableCell className="text-xs font-medium text-foreground">
                    {event.targetEmail || "—"}
                  </TableCell>
                  <TableCell className="text-xs text-muted-foreground">
                    {summarizeEventDelta(event)}
                  </TableCell>
                  <TableCell className="text-xs text-muted-foreground">
                    <span className="inline-flex items-center gap-1">
                      {event.isActingAs ? (
                        <ShieldAlertIcon
                          className="h-3.5 w-3.5 text-warning"
                          aria-label="Modo suporte"
                        />
                      ) : null}
                      {event.actorLabel || "Sistema"}
                    </span>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}
