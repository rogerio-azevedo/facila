"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useActionState } from "react";

import { loginAction, loginWithGoogleAction } from "@/actions/auth";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import type { AuthFormState } from "@/schemas/auth";

const initialState: AuthFormState = {};

export function LoginForm() {
  const searchParams = useSearchParams();
  const reason = searchParams.get("reason");
  const errorParam = searchParams.get("error");
  const [state, formAction, pending] = useActionState(loginAction, initialState);

  const infoNotice =
    reason === "password-changed"
      ? "Senha alterada com sucesso. Faça login novamente com sua nova senha."
      : reason === "session-expired"
        ? "Sua sessão foi encerrada por segurança. Entre novamente para continuar."
        : errorParam === "no-active-company"
          ? "Sua conta não possui nenhuma empresa ativa no momento. Solicite acesso ao administrador."
          : null;

  return (
    <Card className="w-full max-w-md">
      <CardHeader>
        <CardTitle>Entrar</CardTitle>
        <CardDescription>Acesse sua conta Facila</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {infoNotice ? (
          <div className="rounded-md border border-primary/25 bg-accent/50 px-3 py-2 text-xs text-foreground">
            {infoNotice}
          </div>
        ) : null}

        <form action={formAction} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="email">E-mail</Label>
            <Input id="email" name="email" type="email" autoComplete="email" required />
            {state.errors?.email?.map((error) => (
              <p key={error} className="text-sm text-destructive">
                {error}
              </p>
            ))}
          </div>
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label htmlFor="password">Senha</Label>
              <Link
                href="/forgot-password"
                className="text-xs font-medium text-primary underline-offset-4 hover:underline"
              >
                Esqueci minha senha
              </Link>
            </div>
            <Input
              id="password"
              name="password"
              type="password"
              autoComplete="current-password"
              required
            />
            {state.errors?.password?.map((error) => (
              <p key={error} className="text-sm text-destructive">
                {error}
              </p>
            ))}
          </div>
          {state.message ? <p className="text-sm text-destructive">{state.message}</p> : null}
          <Button type="submit" className="w-full" disabled={pending}>
            {pending ? "Entrando..." : "Entrar"}
          </Button>
        </form>

        <div className="flex items-center gap-4">
          <Separator className="flex-1" />
          <span className="text-xs text-muted-foreground">ou</span>
          <Separator className="flex-1" />
        </div>

        <form action={loginWithGoogleAction}>
          <Button type="submit" variant="outline" className="w-full">
            Continuar com Google
          </Button>
        </form>

        <p className="text-center text-sm text-muted-foreground">
          Não tem conta?{" "}
          <Link
            href="/register"
            className="font-medium text-foreground underline-offset-4 hover:underline"
          >
            Cadastre-se
          </Link>
        </p>
      </CardContent>
    </Card>
  );
}
