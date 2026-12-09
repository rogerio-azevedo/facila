"use client";

import { CheckCircle2Icon } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { resetPasswordWithTokenAction } from "@/actions/users";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function ResetPasswordForm({ token }: { token: string }) {
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [doneMessage, setDoneMessage] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (newPassword !== confirmPassword) {
      setError("As senhas não coincidem.");
      return;
    }

    setPending(true);
    try {
      const res = await resetPasswordWithTokenAction({
        token,
        newPassword,
        confirmPassword,
      });
      if (res.error) {
        setError(res.error);
      } else {
        setDoneMessage(res.message ?? "Senha redefinida com sucesso!");
      }
    } catch {
      setError("Não foi possível redefinir a senha. Tente novamente.");
    } finally {
      setPending(false);
    }
  }

  return (
    <Card className="w-full max-w-md shadow-sm">
      <CardHeader>
        <CardTitle>Definir nova senha</CardTitle>
        <CardDescription>
          Escolha uma nova senha segura. Ao salvar, todas as sessões anteriores serão encerradas.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {doneMessage ? (
          <div className="space-y-4">
            <div className="flex items-start gap-2.5 rounded-lg border border-success/30 bg-success-soft p-3 text-sm text-success">
              <CheckCircle2Icon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <p>{doneMessage}</p>
            </div>
            <Button asChild className="w-full">
              <Link href="/login">Ir para o login</Link>
            </Button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="resetNewPassword">Nova senha</Label>
              <Input
                id="resetNewPassword"
                type="password"
                autoComplete="new-password"
                placeholder="Mínimo 8 caracteres com letras e números"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                required
                autoFocus
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="resetConfirmPassword">Confirmar nova senha</Label>
              <Input
                id="resetConfirmPassword"
                type="password"
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                required
              />
            </div>

            {error ? <p className="text-sm font-medium text-destructive">{error}</p> : null}

            <Button type="submit" className="w-full" disabled={pending}>
              {pending ? "Salvando..." : "Redefinir senha"}
            </Button>
          </form>
        )}
      </CardContent>
    </Card>
  );
}
