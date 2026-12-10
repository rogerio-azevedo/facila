import { z } from "zod";

export const companyAccessEventTypeSchema = z.enum([
  "invitation_created",
  "invitation_resent",
  "invitation_revoked",
  "invitation_accepted",
  "member_role_changed",
  "member_operational_updated",
  "member_suspended",
  "member_reactivated",
  "member_removed",
  "password_reset_requested",
  "password_changed",
]);

export const companyAccessEventLabels: Record<
  z.infer<typeof companyAccessEventTypeSchema>,
  string
> = {
  invitation_created: "Convite criado",
  invitation_resent: "Convite reenviado",
  invitation_revoked: "Convite revogado",
  invitation_accepted: "Convite aceito",
  member_role_changed: "Perfil alterado",
  member_operational_updated: "Dados operacionais atualizados",
  member_suspended: "Acesso suspenso",
  member_reactivated: "Acesso reativado",
  member_removed: "Vínculo removido",
  password_reset_requested: "Recuperação de senha solicitada",
  password_changed: "Senha alterada pelo titular",
};

export type CompanyAccessEventTypeInput = z.infer<typeof companyAccessEventTypeSchema>;
