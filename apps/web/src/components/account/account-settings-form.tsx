"use client";

import type { CompanyRole } from "@facila/shared";
import { Building2Icon, CheckCircle2Icon, KeyRoundIcon, UserPenIcon } from "lucide-react";
import { useState } from "react";

import { changeOwnPasswordAction, updateOwnProfileAction } from "@/actions/users";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { companyRoleLabels } from "@/schemas/company-members";

type AccountSettingsFormProps = {
  user: {
    name: string;
    email: string;
    hasPassword: boolean;
  };
  memberships: Array<{
    companyId: string;
    companyName: string;
    role: CompanyRole;
  }>;
};

export function AccountSettingsForm({ user, memberships }: AccountSettingsFormProps) {
  const [name, setName] = useState(user.name);
  const [profilePending, setProfilePending] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [profileSuccess, setProfileSuccess] = useState<string | null>(null);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordPending, setPasswordPending] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    setProfileError(null);
    setProfileSuccess(null);
    setProfilePending(true);
    try {
      const res = await updateOwnProfileAction({ name });
      if (res.error) {
        setProfileError(res.error);
      } else {
        setProfileSuccess(res.message ?? "Nome atualizado com sucesso.");
      }
    } catch {
      setProfileError("Erro ao atualizar seu nome.");
    } finally {
      setProfilePending(false);
    }
  }

  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault();
    setPasswordError(null);

    if (newPassword !== confirmPassword) {
      setPasswordError("As novas senhas não coincidem.");
      return;
    }

    setPasswordPending(true);
    try {
      const res = await changeOwnPasswordAction({
        currentPassword: user.hasPassword ? currentPassword : undefined,
        newPassword,
        confirmPassword,
      });
      if (res?.error) {
        setPasswordError(res.error);
        setPasswordPending(false);
      }
    } catch {
      setPasswordError("Erro ao atualizar sua senha.");
      setPasswordPending(false);
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <UserPenIcon className="h-4 w-4 text-primary" aria-hidden="true" />
            Identidade global
          </CardTitle>
          <CardDescription>
            Seu nome e e-mail valem para todas as empresas vinculadas à sua conta Facila.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSaveProfile} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="ownEmail">E-mail de login</Label>
              <Input
                id="ownEmail"
                value={user.email}
                disabled
                className="bg-muted text-muted-foreground"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ownName">Nome completo</Label>
              <Input
                id="ownName"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                minLength={2}
              />
            </div>
            {profileError ? (
              <p className="text-sm font-medium text-destructive">{profileError}</p>
            ) : null}
            {profileSuccess ? (
              <p className="flex items-center gap-1.5 text-sm font-medium text-success">
                <CheckCircle2Icon className="h-4 w-4" aria-hidden="true" />
                {profileSuccess}
              </p>
            ) : null}
            <Button type="submit" disabled={profilePending}>
              {profilePending ? "Salvando..." : "Salvar nome"}
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <KeyRoundIcon className="h-4 w-4 text-primary" aria-hidden="true" />
            Alterar senha
          </CardTitle>
          <CardDescription>
            Apenas você controla sua senha. Ao alterar, todas as sessões Web e Mobile anteriores são
            encerradas imediatamente.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleChangePassword} className="space-y-4">
            {user.hasPassword ? (
              <div className="space-y-1.5">
                <Label htmlFor="currentPassword">Senha atual</Label>
                <Input
                  id="currentPassword"
                  type="password"
                  autoComplete="current-password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  required
                />
              </div>
            ) : null}
            <div className="space-y-1.5">
              <Label htmlFor="newPassword">Nova senha</Label>
              <Input
                id="newPassword"
                type="password"
                autoComplete="new-password"
                placeholder="Mínimo 8 caracteres com letras e números"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="confirmPassword">Confirmar nova senha</Label>
              <Input
                id="confirmPassword"
                type="password"
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                required
              />
            </div>
            {passwordError ? (
              <p className="text-sm font-medium text-destructive">{passwordError}</p>
            ) : null}
            <Button type="submit" disabled={passwordPending}>
              {passwordPending ? "Atualizando..." : "Alterar senha e encerrar sessões"}
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card className="lg:col-span-2">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Building2Icon className="h-4 w-4 text-primary" aria-hidden="true" />
            Empresas vinculadas ({memberships.length})
          </CardTitle>
          <CardDescription>
            Perfis ativos concedidos à sua conta em cada empresa.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {memberships.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Nenhum vínculo empresarial ativo no momento.
            </p>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              {memberships.map((m) => (
                <div
                  key={m.companyId}
                  className="flex items-center justify-between rounded-lg border bg-muted/25 px-3.5 py-2.5"
                >
                  <span className="truncate text-sm font-medium text-foreground">
                    {m.companyName}
                  </span>
                  <span className="rounded-full bg-accent px-2.5 py-0.5 text-xs font-medium text-primary">
                    {companyRoleLabels[m.role]}
                  </span>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
