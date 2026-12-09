"use client";

import type { CompanyRole } from "@facila/shared";
import { AlertTriangleIcon, ShieldCheckIcon } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { loginWithGoogleAction, logoutAction } from "@/actions/auth";
import { acceptCompanyInvitationAction } from "@/actions/company-invitations";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { companyRoleDescriptions, companyRoleLabels } from "@/schemas/company-members";

type InviteAcceptanceFormProps = {
  token: string;
  email: string;
  companyName: string;
  role: CompanyRole;
  isExistingUser: boolean;
  hasPassword: boolean;
  isSignedInAsInvitedUser: boolean;
  signedInDifferentEmail: string | null;
};

export function InviteAcceptanceForm({
  token,
  email,
  companyName,
  role,
  isExistingUser,
  hasPassword,
  isSignedInAsInvitedUser,
  signedInDifferentEmail,
}: InviteAcceptanceFormProps) {
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const roleLabel = companyRoleLabels[role];
  const roleDescription = companyRoleDescriptions[role];

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (!isExistingUser) {
      if (name.trim().length < 2) {
        setError("Por favor, digite seu nome completo.");
        return;
      }
      if (password.length < 8 || !/[a-zA-Z]/.test(password) || !/[0-9]/.test(password)) {
        setError("A senha deve ter ao menos 8 caracteres, com letras e números.");
        return;
      }
      if (password !== confirmPassword) {
        setError("As senhas não coincidem.");
        return;
      }
    } else if (!isSignedInAsInvitedUser && hasPassword && !password) {
      setError("Por favor, informe sua senha atual.");
      return;
    }

    setPending(true);
    try {
      const result = await acceptCompanyInvitationAction({
        token,
        name: isExistingUser ? undefined : name.trim(),
        password: isSignedInAsInvitedUser ? undefined : password || undefined,
      });

      if (result && "error" in result && result.error) {
        setError(result.error);
        setPending(false);
      }
    } catch {
      setError("Ocorreu um erro ao processar seu acesso. Tente novamente.");
      setPending(false);
    }
  }

  return (
    <Card className="w-full max-w-md shadow-lg">
      <CardHeader className="space-y-1.5">
        <div className="mb-1 inline-flex items-center gap-1.5 self-start rounded-full bg-primary/10 px-3 py-1 text-xs font-medium text-primary">
          <ShieldCheckIcon className="h-3.5 w-3.5" aria-hidden="true" />
          Convite como {roleLabel}
        </div>
        <CardTitle className="text-xl">
          {isExistingUser ? "Ingressar na empresa" : "Primeiro acesso ao Facila"}
        </CardTitle>
        <CardDescription>
          Você foi convidado para acessar{" "}
          <strong className="font-semibold text-foreground">{companyName}</strong>.
        </CardDescription>
        <p className="rounded-md bg-muted/50 px-3 py-2 text-xs text-muted-foreground">
          {roleDescription}
        </p>
      </CardHeader>
      <CardContent className="space-y-4">
        {signedInDifferentEmail ? (
          <div className="space-y-2 rounded-lg border border-warning/40 bg-warning-soft p-3 text-xs text-warning">
            <div className="flex items-start gap-2">
              <AlertTriangleIcon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <p>
                Você está conectado como <strong>{signedInDifferentEmail}</strong>, mas este convite
                é destinado a <strong>{email}</strong>. Ao confirmar abaixo, sua sessão será trocada
                para a conta convidada.
              </p>
            </div>
            <form action={logoutAction}>
              <Button type="submit" variant="outline" size="sm" className="h-7 text-xs">
                Sair da sessão atual
              </Button>
            </form>
          </div>
        ) : null}

        {isExistingUser && !hasPassword && !isSignedInAsInvitedUser ? (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">
              A conta <strong>{email}</strong> usa login com Google. Entre com Google para aceitar o
              convite e entrar diretamente em <strong>{companyName}</strong>.
            </p>
            <form action={loginWithGoogleAction}>
              <Button type="submit" className="w-full">
                Entrar com Google
              </Button>
            </form>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="email">E-mail convidado</Label>
              <Input
                id="email"
                type="email"
                value={email}
                disabled
                className="bg-muted text-muted-foreground"
              />
            </div>

            {!isExistingUser ? (
              <div className="space-y-1.5">
                <Label htmlFor="name">Seu nome completo</Label>
                <Input
                  id="name"
                  name="name"
                  placeholder="Ex: João da Silva"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                  autoFocus
                />
              </div>
            ) : null}

            {!isSignedInAsInvitedUser ? (
              <div className="space-y-1.5">
                <Label htmlFor="password">
                  {isExistingUser ? "Sua senha atual" : "Crie uma senha"}
                </Label>
                <Input
                  id="password"
                  name="password"
                  type="password"
                  placeholder={
                    isExistingUser
                      ? "Digite sua senha atual"
                      : "Mínimo 8 caracteres com letras e números"
                  }
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
              </div>
            ) : (
              <div className="rounded-md border border-primary/20 bg-accent/40 p-3 text-xs text-foreground">
                Você já está autenticado como <strong>{email}</strong>. Ao confirmar, sua empresa
                ativa passará imediatamente para <strong>{companyName}</strong>.
              </div>
            )}

            {!isExistingUser ? (
              <div className="space-y-1.5">
                <Label htmlFor="confirmPassword">Confirme a senha</Label>
                <Input
                  id="confirmPassword"
                  name="confirmPassword"
                  type="password"
                  placeholder="Repita sua senha"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  required
                />
              </div>
            ) : null}

            {error ? <p className="text-sm font-medium text-destructive">{error}</p> : null}

            <Button type="submit" className="w-full" disabled={pending}>
              {pending
                ? "Processando..."
                : isSignedInAsInvitedUser
                  ? `Aceitar e entrar em ${companyName}`
                  : isExistingUser
                    ? `Confirmar e acessar ${companyName}`
                    : "Concluir cadastro e acessar"}
            </Button>
          </form>
        )}

        <div className="mt-4 text-center text-xs text-muted-foreground">
          {isExistingUser ? (
            <>
              Esqueceu sua senha?{" "}
              <Link
                href="/forgot-password"
                className="underline underline-offset-4 hover:text-foreground"
              >
                Recuperar acesso
              </Link>
              {" · "}
            </>
          ) : null}
          <Link href="/login" className="underline underline-offset-4 hover:text-foreground">
            Ir para Login
          </Link>
        </div>
      </CardContent>
    </Card>
  );
}
