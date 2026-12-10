"use client";

import { MailCheckIcon } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { requestPasswordResetAction } from "@/actions/users";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function ForgotPasswordForm() {
  const [email, setEmail] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccessMessage(null);
    setPending(true);
    try {
      const res = await requestPasswordResetAction({ email });
      if (res.error) {
        setError(res.error);
      } else {
        setSuccessMessage(
          res.message ??
            "Se existir uma conta ativa com este e-mail, enviaremos um link de redefinição.",
        );
      }
    } catch {
      setError("Erro ao solicitar recuperação de senha. Tente novamente.");
    } finally {
      setPending(false);
    }
  }

  return (
    <Card className="w-full max-w-md shadow-sm">
      <CardHeader>
        <CardTitle>Recuperar senha</CardTitle>
        <CardDescription>
          Informe o e-mail da sua conta Facila para receber um link seguro de redefinição válido por
          60 minutos.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {successMessage ? (
          <div className="space-y-4">
            <div className="flex items-start gap-2.5 rounded-lg border border-success/30 bg-success-soft p-3 text-sm text-success">
              <MailCheckIcon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <p>{successMessage}</p>
            </div>
            <Button asChild variant="outline" className="w-full">
              <Link href="/login">Voltar para o login</Link>
            </Button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="forgotEmail">E-mail</Label>
              <Input
                id="forgotEmail"
                type="email"
                autoComplete="email"
                placeholder="seu@email.com.br"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                autoFocus
              />
            </div>

            {error ? <p className="text-sm font-medium text-destructive">{error}</p> : null}

            <Button type="submit" className="w-full" disabled={pending}>
              {pending ? "Enviando..." : "Enviar link de recuperação"}
            </Button>

            <p className="text-center text-xs text-muted-foreground">
              Lembrou a senha?{" "}
              <Link href="/login" className="underline underline-offset-4 hover:text-foreground">
                Voltar para o login
              </Link>
            </p>
          </form>
        )}
      </CardContent>
    </Card>
  );
}
