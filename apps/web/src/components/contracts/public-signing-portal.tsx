"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import {
  CameraIcon,
  CheckCircle2Icon,
  ClockIcon,
  EraserIcon,
  FileDownIcon,
  IdCardIcon,
  KeyRoundIcon,
  LockIcon,
  MapPinIcon,
  MessageSquareWarningIcon,
  PenLineIcon,
  ShieldCheckIcon,
  TypeIcon,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import {
  CONTRACT_SIGNER_STATUS_LABELS,
  type ContractSignerStatus,
} from "@/schemas/contract-document-signers";
import type { PublicSigningSessionData } from "@/server/contracts/signature-engine-service";

function formatCpfInput(raw: string): string {
  const d = raw.replace(/\D/g, "").slice(0, 11);
  if (d.length <= 3) return d;
  if (d.length <= 6) return `${d.slice(0, 3)}.${d.slice(3)}`;
  if (d.length <= 9) return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6)}`;
  return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`;
}

async function compressImageToJpegDataUrl(file: File, maxDim = 1200): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));
  const w = Math.max(1, Math.round(bitmap.width * scale));
  const h = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas indisponível");
  ctx.drawImage(bitmap, 0, 0, w, h);
  bitmap.close();
  return canvas.toDataURL("image/jpeg", 0.82);
}

export function PublicSigningPortal({
  token,
  session,
}: {
  token: string;
  session: PublicSigningSessionData;
}) {
  const [signerStatus, setSignerStatus] = useState<ContractSignerStatus>(session.signer.status);
  const [docCompleted, setDocCompleted] = useState(session.document.status === "signed");
  const [otpVerified, setOtpVerified] = useState(session.signer.otpVerified);
  const [otpRequested, setOtpRequested] = useState(false);
  const [otpCode, setOtpCode] = useState("");
  const [devHintCode, setDevHintCode] = useState<string | null>(null);

  const [signerName, setSignerName] = useState(session.signer.name);
  const [cpf, setCpf] = useState(
    session.signer.documentCpf ? formatCpfInput(session.signer.documentCpf) : "",
  );
  const [signatureType, setSignatureType] = useState<"drawn" | "typed">("drawn");
  const [typedSignature, setTypedSignature] = useState(session.signer.name);
  const [selfieDataUrl, setSelfieDataUrl] = useState<string | null>(null);
  const [idDocDataUrl, setIdDocDataUrl] = useState<string | null>(null);
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [geo, setGeo] = useState<{
    latitude: number;
    longitude: number;
    accuracyMeters?: number;
  } | null>(null);
  const [geoStatus, setGeoStatus] = useState<string | null>(null);

  const [rejectMode, setRejectMode] = useState(false);
  const [rejectReason, setRejectReason] = useState("");

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  // Canvas de assinatura manuscrita
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const isDrawingRef = useRef(false);
  const [hasDrawnStroke, setHasDrawnStroke] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.strokeStyle = "#003366";
    ctx.lineWidth = 2.4;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
  }, [signatureType, otpVerified]);

  function getCanvasCoords(e: React.PointerEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  }

  function handlePointerDown(e: React.PointerEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.setPointerCapture(e.pointerId);
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const { x, y } = getCanvasCoords(e);
    ctx.beginPath();
    ctx.moveTo(x, y);
    isDrawingRef.current = true;
    setHasDrawnStroke(true);
  }

  function handlePointerMove(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!isDrawingRef.current || !canvasRef.current) return;
    const ctx = canvasRef.current.getContext("2d");
    if (!ctx) return;
    const { x, y } = getCanvasCoords(e);
    ctx.lineTo(x, y);
    ctx.stroke();
  }

  function handlePointerUp() {
    isDrawingRef.current = false;
  }

  function handleClearCanvas() {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    setHasDrawnStroke(false);
  }

  function handleCaptureLocation() {
    if (!navigator.geolocation) {
      setGeoStatus("Navegador não suporta geolocalização.");
      return;
    }
    setGeoStatus("Obtendo localização...");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGeo({
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          accuracyMeters: Math.round(pos.coords.accuracy),
        });
        setGeoStatus("Localização registrada na trilha de auditoria.");
      },
      () => {
        setGeoStatus("Permissão de localização não concedida (opcional).");
      },
      { enableHighAccuracy: true, timeout: 8000 },
    );
  }

  async function handleRequestOtp() {
    setError(null);
    setInfo(null);
    setLoading(true);
    try {
      const resp = await fetch(`/api/public/contracts/sign/${encodeURIComponent(token)}/otp`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "request" }),
      });
      const json = (await resp.json()) as {
        success?: boolean;
        maskedEmail?: string;
        expiresInMinutes?: number;
        devHintCode?: string;
        error?: string;
      };
      if (!resp.ok || !json.success) {
        setError(json.error ?? "Não foi possível enviar o código.");
        return;
      }
      setOtpRequested(true);
      setDevHintCode(json.devHintCode ?? null);
      setInfo(
        `Enviamos um código de 6 dígitos para ${json.maskedEmail}. Válido por ${json.expiresInMinutes ?? 10} minutos.`,
      );
    } catch {
      setError("Falha de conexão ao solicitar o código.");
    } finally {
      setLoading(false);
    }
  }

  async function handleVerifyOtp(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setLoading(true);
    try {
      const resp = await fetch(`/api/public/contracts/sign/${encodeURIComponent(token)}/otp`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "verify", code: otpCode.trim() }),
      });
      const json = (await resp.json()) as { success?: boolean; error?: string };
      if (!resp.ok || !json.success) {
        setError(json.error ?? "Código incorreto.");
        return;
      }
      setOtpVerified(true);
      setInfo("Identidade confirmada com sucesso! Agora conclua sua assinatura abaixo.");
    } catch {
      setError("Falha de conexão ao validar o código.");
    } finally {
      setLoading(false);
    }
  }

  async function handleSignSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setInfo(null);

    if (signatureType === "drawn" && !hasDrawnStroke) {
      setError("Desenhe sua assinatura no quadro acima (ou alterne para assinatura tipográfica).");
      return;
    }

    if (session.signer.requiresKyc && (!selfieDataUrl || !idDocDataUrl)) {
      setError(
        "Este documento exige foto da sua Selfie e foto de um documento oficial (RG ou CNH) para concluir.",
      );
      return;
    }

    const signatureDataUrl =
      signatureType === "drawn" && canvasRef.current
        ? canvasRef.current.toDataURL("image/png")
        : null;

    setLoading(true);
    try {
      const resp = await fetch(`/api/public/contracts/sign/${encodeURIComponent(token)}/submit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          decision: "sign",
          signerName,
          documentCpf: cpf,
          signatureType,
          signatureDataUrl,
          signatureDisplayText: signatureType === "typed" ? typedSignature : signerName,
          ...(session.signer.requiresKyc ? { selfieDataUrl, idDocDataUrl } : {}),
          acceptedLegalTerms: acceptedTerms,
          geolocation: geo,
        }),
      });
      const json = (await resp.json()) as {
        success?: boolean;
        documentCompleted?: boolean;
        error?: string;
      };
      if (!resp.ok || !json.success) {
        setError(json.error ?? "Não foi possível registrar sua assinatura.");
        return;
      }
      setSignerStatus("signed");
      if (json.documentCompleted) {
        setDocCompleted(true);
      }
    } catch {
      setError("Falha de conexão ao enviar assinatura.");
    } finally {
      setLoading(false);
    }
  }

  async function handleRejectSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const resp = await fetch(`/api/public/contracts/sign/${encodeURIComponent(token)}/submit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          decision: "reject",
          reason: rejectReason,
        }),
      });
      const json = (await resp.json()) as { success?: boolean; error?: string };
      if (!resp.ok || !json.success) {
        setError(json.error ?? "Não foi possível registrar a recusa.");
        return;
      }
      setSignerStatus("rejected");
      setRejectMode(false);
    } catch {
      setError("Falha de conexão.");
    } finally {
      setLoading(false);
    }
  }

  const canActNow = session.canSign && signerStatus !== "signed" && signerStatus !== "rejected";

  return (
    <div className="min-h-screen bg-background px-4 py-6">
      <div className="mx-auto max-w-4xl space-y-5">
        {/* Cabeçalho institucional */}
        <header className="rounded-xl bg-navy p-6 text-primary-foreground shadow-sm">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1">
              {session.company.logoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={session.company.logoUrl}
                  alt={session.company.name}
                  className="mb-2 max-h-10 max-w-44 rounded bg-card/95 object-contain px-2 py-1"
                />
              ) : null}
              <p className="flex items-center gap-1.5 text-xs uppercase tracking-wider text-sky">
                <ShieldCheckIcon className="size-3.5" />
                Assinatura Eletrônica Avançada · Fácila ERP
              </p>
              <h1 className="text-xl font-bold">{session.company.name}</h1>
              <p className="text-xs text-primary-foreground/75">
                {[session.company.legalName, session.company.phone, session.company.email]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            </div>
            <div className="text-right">
              <span className="inline-block rounded-md bg-primary-foreground/15 px-3 py-1 font-mono text-xs font-semibold">
                {session.document.code}
              </span>
              <p className="mt-1.5 font-mono text-[11px] text-sky">
                Verificação: {session.document.verificationCode}
              </p>
            </div>
          </div>
        </header>

        {/* Banners de status */}
        {signerStatus === "signed" ? (
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-success/40 bg-success-soft p-5 text-success">
            <div className="flex items-start gap-3">
              <CheckCircle2Icon className="mt-0.5 size-6 shrink-0" />
              <div className="space-y-1">
                <p className="font-bold">
                  {docCompleted
                    ? "Documento assinado por todas as partes e concluído!"
                    : "Sua assinatura foi registrada com sucesso!"}
                </p>
                <p className="text-xs">
                  {docCompleted
                    ? "O Certificado de Assinaturas com QR Code e trilha SHA-256 foi anexado ao PDF final e enviado por e-mail."
                    : "Assim que os demais signatários concluírem, você receberá a via final assinada no seu e-mail."}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" className="bg-card text-foreground" asChild>
                <a
                  href={`/api/public/contracts/sign/${encodeURIComponent(token)}/pdf`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <FileDownIcon className="size-4" />
                  {docCompleted ? "Baixar PDF Assinado" : "Baixar PDF"}
                </a>
              </Button>
              <Button size="sm" asChild>
                <Link href={`/verificar/${session.document.verificationCode}`} target="_blank">
                  <ShieldCheckIcon className="size-4" />
                  Validar Autenticidade
                </Link>
              </Button>
            </div>
          </div>
        ) : signerStatus === "rejected" || session.document.status === "rejected" ? (
          <div className="rounded-xl border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive">
            Este documento teve solicitação de ajuste / recusa registrada. Entre em contato com{" "}
            <strong>{session.company.name}</strong> para uma nova versão.
          </div>
        ) : session.document.status === "canceled" ? (
          <div className="rounded-xl border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive">
            Este envelope de assinatura foi cancelado pelo emissor.
          </div>
        ) : session.isExpired ? (
          <div className="flex items-center gap-2 rounded-xl border border-warning/40 bg-warning-soft p-4 text-sm text-warning">
            <ClockIcon className="size-5 shrink-0" />
            O prazo para assinar este documento expirou. Solicite um novo envio a{" "}
            <strong>{session.company.name}</strong>.
          </div>
        ) : !session.isTurnReady ? (
          <div className="flex items-center gap-2 rounded-xl border border-primary/30 bg-sky/25 p-4 text-sm text-navy">
            <ClockIcon className="size-5 shrink-0 text-primary" />
            Este documento usa assinatura sequencial. Aguardando a conclusão da parte anterior para
            liberar sua assinatura.
          </div>
        ) : null}

        {/* Visualização do documento */}
        <Card>
          <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
            <div>
              <CardTitle className="text-lg text-navy">{session.document.title}</CardTitle>
              <p className="mt-1 text-xs text-muted-foreground">
                Signatário convidado:{" "}
                <strong className="text-foreground">{session.signer.name}</strong> (
                {session.signer.roleLabel}) · {session.signer.maskedEmail}
              </p>
            </div>
            <Button size="sm" variant="outline" asChild>
              <a
                href={`/api/public/contracts/sign/${encodeURIComponent(token)}/pdf`}
                target="_blank"
                rel="noopener noreferrer"
              >
                <FileDownIcon className="size-4" />
                Baixar PDF
              </a>
            </Button>
          </CardHeader>
          <CardContent className="space-y-4">
            {session.document.renderedHtml ? (
              <div
                className="max-h-[540px] overflow-y-auto rounded-lg border bg-background/40 p-5 text-sm leading-relaxed text-foreground [&_h1]:mb-3 [&_h1]:text-center [&_h1]:text-lg [&_h1]:font-bold [&_h1]:text-navy [&_h2]:mt-4 [&_h2]:mb-2 [&_h2]:text-base [&_h2]:font-bold [&_h2]:text-navy [&_p]:mb-2.5 [&_table]:my-3 [&_table]:w-full [&_table]:border-collapse [&_td]:border [&_td]:border-border [&_td]:p-2 [&_td]:text-xs [&_th]:border [&_th]:border-border [&_th]:bg-muted [&_th]:p-2 [&_th]:text-left [&_th]:text-xs [&_th]:font-semibold"
                dangerouslySetInnerHTML={{ __html: session.document.renderedHtml }}
              />
            ) : (
              <iframe
                src={`/api/public/contracts/sign/${encodeURIComponent(token)}/pdf`}
                title={session.document.title}
                className="h-[540px] w-full rounded-lg border"
              />
            )}

            {/* Participantes */}
            <div className="rounded-lg border bg-muted/20 p-3">
              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-navy">
                Partes deste documento
              </p>
              <div className="grid gap-2 sm:grid-cols-2">
                {session.otherSigners.map((s, idx) => (
                  <div
                    key={`${s.name}-${idx}`}
                    className="flex items-center justify-between gap-2 rounded-md border bg-card px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-medium text-foreground">{s.name}</p>
                      <p className="text-[11px] text-muted-foreground">{s.roleLabel}</p>
                    </div>
                    <span
                      className={cn(
                        "shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold",
                        s.status === "signed"
                          ? "bg-success-soft text-success"
                          : "bg-muted text-muted-foreground",
                      )}
                    >
                      {CONTRACT_SIGNER_STATUS_LABELS[s.status]}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Fluxo de Assinatura em 2 passos */}
        {canActNow ? (
          <Card className="border-primary/40">
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-base text-navy">
                <LockIcon className="size-4 text-primary" />
                {rejectMode ? "Solicitar ajuste / recusar documento" : "Assinar Eletronicamente"}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {error ? (
                <div className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs font-medium text-destructive">
                  {error}
                </div>
              ) : null}
              {info ? (
                <div className="rounded-md border border-primary/30 bg-sky/25 px-3 py-2 text-xs font-medium text-navy">
                  {info}
                </div>
              ) : null}

              {rejectMode ? (
                <form onSubmit={handleRejectSubmit} className="space-y-3">
                  <div className="space-y-1">
                    <Label htmlFor="rej-reason" className="text-xs">
                      Informe o motivo da recusa ou o ajuste necessário *
                    </Label>
                    <textarea
                      id="rej-reason"
                      rows={3}
                      value={rejectReason}
                      onChange={(e) => setRejectReason(e.target.value)}
                      placeholder="Ex.: O valor mensal ou a data de início precisam ser ajustados..."
                      required
                      className="w-full rounded-md border bg-card px-3 py-2 text-sm"
                    />
                  </div>
                  <div className="flex justify-end gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setRejectMode(false)}
                    >
                      Voltar
                    </Button>
                    <Button type="submit" variant="destructive" size="sm" disabled={loading}>
                      {loading ? "Registrando..." : "Confirmar recusa"}
                    </Button>
                  </div>
                </form>
              ) : !otpVerified ? (
                /* PASSO 1: Validação OTP por e-mail */
                <div className="space-y-4">
                  <div className="flex items-start gap-3 rounded-lg border bg-muted/20 p-4">
                    <KeyRoundIcon className="mt-0.5 size-5 shrink-0 text-primary" />
                    <div className="space-y-1 text-xs">
                      <p className="font-semibold text-navy">
                        Passo 1 de 2 — Confirme sua identidade por e-mail (OTP)
                      </p>
                      <p className="text-muted-foreground">
                        Para garantir validade jurídica (Assinatura Eletrônica Avançada), enviaremos
                        um código de uso único de 6 dígitos para{" "}
                        <strong className="text-foreground">{session.signer.maskedEmail}</strong>.
                      </p>
                    </div>
                  </div>

                  {!otpRequested ? (
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="text-xs text-muted-foreground"
                        onClick={() => setRejectMode(true)}
                      >
                        <MessageSquareWarningIcon className="size-3.5" />
                        Preciso de um ajuste / Recusar
                      </Button>
                      <Button type="button" onClick={() => void handleRequestOtp()} disabled={loading}>
                        <KeyRoundIcon className="size-4" />
                        {loading ? "Enviando código..." : "Enviar código para meu e-mail"}
                      </Button>
                    </div>
                  ) : (
                    <form onSubmit={handleVerifyOtp} className="space-y-3">
                      {devHintCode ? (
                        <div className="rounded-md border border-warning/40 bg-warning-soft px-3 py-2 font-mono text-xs text-warning">
                          Ambiente de desenvolvimento sem SMTP: código OTP gerado ={" "}
                          <strong>{devHintCode}</strong>
                        </div>
                      ) : null}
                      <div className="flex flex-wrap items-end gap-2">
                        <div className="min-w-[180px] flex-1 space-y-1">
                          <Label htmlFor="otp-input" className="text-xs">
                            Digite o código de 6 dígitos recebido no e-mail *
                          </Label>
                          <Input
                            id="otp-input"
                            inputMode="numeric"
                            maxLength={6}
                            value={otpCode}
                            onChange={(e) =>
                              setOtpCode(e.target.value.replace(/\D/g, "").slice(0, 6))
                            }
                            placeholder="000000"
                            className="font-mono text-lg tracking-[0.25em]"
                            required
                          />
                        </div>
                        <Button type="submit" disabled={loading || otpCode.length !== 6}>
                          {loading ? "Validando..." : "Validar código"}
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          disabled={loading}
                          onClick={() => void handleRequestOtp()}
                        >
                          Reenviar
                        </Button>
                      </div>
                    </form>
                  )}
                </div>
              ) : (
                /* PASSO 2: Dados pessoais, Assinatura visual e Consentimento */
                <form onSubmit={handleSignSubmit} className="space-y-4">
                  <div className="flex items-center gap-2 rounded-md border border-success/40 bg-success-soft px-3 py-2 text-xs font-medium text-success">
                    <CheckCircle2Icon className="size-4" />
                    Passo 1 concluído (e-mail verificado via OTP). Finalize sua assinatura abaixo.
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1">
                      <Label htmlFor="sign-name" className="text-xs">
                        Seu nome completo *
                      </Label>
                      <Input
                        id="sign-name"
                        value={signerName}
                        onChange={(e) => {
                          setSignerName(e.target.value);
                          setTypedSignature(e.target.value);
                        }}
                        required
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="sign-cpf" className="text-xs">
                        Seu CPF *
                      </Label>
                      <Input
                        id="sign-cpf"
                        inputMode="numeric"
                        value={cpf}
                        onChange={(e) => setCpf(formatCpfInput(e.target.value))}
                        placeholder="000.000.000-00"
                        required
                      />
                    </div>
                  </div>

                  {/* Escolha entre Desenhar ou Tipográfica */}
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Label className="text-xs">Sua assinatura *</Label>
                      <div className="flex rounded-md border bg-muted/30 p-0.5 text-xs">
                        <button
                          type="button"
                          onClick={() => setSignatureType("drawn")}
                          className={cn(
                            "flex items-center gap-1 rounded px-2.5 py-1 font-medium transition-colors",
                            signatureType === "drawn"
                              ? "bg-primary text-primary-foreground"
                              : "text-muted-foreground hover:text-foreground",
                          )}
                        >
                          <PenLineIcon className="size-3.5" />
                          Desenhar
                        </button>
                        <button
                          type="button"
                          onClick={() => setSignatureType("typed")}
                          className={cn(
                            "flex items-center gap-1 rounded px-2.5 py-1 font-medium transition-colors",
                            signatureType === "typed"
                              ? "bg-primary text-primary-foreground"
                              : "text-muted-foreground hover:text-foreground",
                          )}
                        >
                          <TypeIcon className="size-3.5" />
                          Digitar
                        </button>
                      </div>
                    </div>

                    {signatureType === "drawn" ? (
                      <div className="space-y-1.5">
                        <div className="relative overflow-hidden rounded-lg border-2 border-dashed border-primary/30 bg-card">
                          <canvas
                            ref={canvasRef}
                            width={680}
                            height={180}
                            onPointerDown={handlePointerDown}
                            onPointerMove={handlePointerMove}
                            onPointerUp={handlePointerUp}
                            onPointerLeave={handlePointerUp}
                            className="h-40 w-full cursor-crosshair touch-none"
                          />
                          {!hasDrawnStroke ? (
                            <span className="pointer-events-none absolute inset-0 flex items-center justify-center text-xs text-muted-foreground">
                              Assine aqui com o mouse ou com o dedo
                            </span>
                          ) : null}
                        </div>
                        <div className="flex justify-end">
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="h-7 text-xs"
                            onClick={handleClearCanvas}
                          >
                            <EraserIcon className="size-3.5" />
                            Limpar traço
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-2">
                        <Input
                          value={typedSignature}
                          onChange={(e) => setTypedSignature(e.target.value)}
                          placeholder="Digite como deseja que sua assinatura apareça"
                        />
                        <div className="flex h-24 items-center justify-center rounded-lg border bg-card px-4 font-serif text-3xl italic text-navy">
                          {typedSignature || signerName}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Captura de Selfie + RG/CNH (KYC reforçado) quando exigido */}
                  {session.signer.requiresKyc ? (
                    <div className="space-y-3 rounded-lg border border-primary/30 bg-sky/10 p-4">
                      <div>
                        <p className="text-xs font-semibold text-navy">
                          Validação Reforçada de Identidade (Selfie + RG/CNH) *
                        </p>
                        <p className="mt-0.5 text-[11px] text-muted-foreground">
                          Exigida para este contrato. As imagens são criptografadas (AES-256-GCM) e
                          utilizadas exclusivamente para comprovação de autoria jurídica (LGPD).
                        </p>
                      </div>
                      <div className="grid gap-3 sm:grid-cols-2">
                        <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-primary/40 bg-card p-3 text-center hover:bg-muted/30">
                          {selfieDataUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={selfieDataUrl}
                              alt="Prévia da Selfie"
                              className="h-24 w-24 rounded-md object-cover"
                            />
                          ) : (
                            <CameraIcon className="size-6 text-primary" />
                          )}
                          <span className="text-xs font-medium text-navy">
                            {selfieDataUrl ? "Trocar Selfie" : "Tirar / Enviar Selfie *"}
                          </span>
                          <input
                            type="file"
                            accept="image/*"
                            capture="user"
                            className="hidden"
                            onChange={async (e) => {
                              const f = e.target.files?.[0];
                              if (!f) return;
                              try {
                                const compressed = await compressImageToJpegDataUrl(f);
                                setSelfieDataUrl(compressed);
                              } catch {
                                setError("Não foi possível processar a imagem da Selfie.");
                              }
                            }}
                          />
                        </label>

                        <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-primary/40 bg-card p-3 text-center hover:bg-muted/30">
                          {idDocDataUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={idDocDataUrl}
                              alt="Prévia do Documento"
                              className="h-24 w-32 rounded-md object-cover"
                            />
                          ) : (
                            <IdCardIcon className="size-6 text-primary" />
                          )}
                          <span className="text-xs font-medium text-navy">
                            {idDocDataUrl ? "Trocar RG/CNH" : "Foto do RG ou CNH *"}
                          </span>
                          <input
                            type="file"
                            accept="image/*"
                            capture="environment"
                            className="hidden"
                            onChange={async (e) => {
                              const f = e.target.files?.[0];
                              if (!f) return;
                              try {
                                const compressed = await compressImageToJpegDataUrl(f);
                                setIdDocDataUrl(compressed);
                              } catch {
                                setError("Não foi possível processar a foto do documento.");
                              }
                            }}
                          />
                        </label>
                      </div>
                    </div>
                  ) : null}

                  {/* Geolocalização opcional */}
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border bg-muted/20 px-3 py-2 text-xs">
                    <span className="flex items-center gap-1.5 text-muted-foreground">
                      <MapPinIcon className="size-3.5 text-primary" />
                      {geoStatus || "Geolocalização opcional para reforçar a trilha de evidências."}
                    </span>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-7 text-xs"
                      onClick={handleCaptureLocation}
                    >
                      {geo ? "Atualizar localização" : "Registrar localização"}
                    </Button>
                  </div>

                  {/* Aceite jurídico explícito */}
                  <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-primary/25 bg-sky/15 p-3 text-xs leading-relaxed text-foreground">
                    <input
                      type="checkbox"
                      checked={acceptedTerms}
                      onChange={(e) => setAcceptedTerms(e.target.checked)}
                      className="mt-0.5 size-4 shrink-0 accent-primary"
                      required
                    />
                    <span>
                      Declaro que li integralmente o documento{" "}
                      <strong>{session.document.code}</strong> e concordo expressamente com seus
                      termos e com a validade jurídica desta{" "}
                      <strong>Assinatura Eletrônica Avançada</strong> realizada via Fácila ERP, nos
                      termos da MP nº 2.200-2/2001 (art. 10, § 2º), Lei nº 14.063/2020 e art. 784,
                      § 4º do Código de Processo Civil (Lei nº 14.620/2023).
                    </span>
                  </label>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="text-xs text-muted-foreground"
                      onClick={() => setRejectMode(true)}
                    >
                      <MessageSquareWarningIcon className="size-3.5" />
                      Recusar / Pedir ajuste
                    </Button>
                    <Button
                      type="submit"
                      disabled={loading || !acceptedTerms}
                      className="bg-success text-primary-foreground hover:bg-success/90"
                    >
                      <ShieldCheckIcon className="size-4" />
                      {loading ? "Selando assinatura..." : "Concluir Assinatura Eletrônica"}
                    </Button>
                  </div>
                </form>
              )}
            </CardContent>
          </Card>
        ) : null}

        <footer className="space-y-1.5 text-center text-[11px] text-muted-foreground">
          <p>
            Ambiente protegido por Fácila ERP · Integridade SHA-256 + Trilha de Auditoria Imutável.
          </p>
          <p>
            Dúvidas sobre a validade legal?{" "}
            <Link
              href="/verificar/validade-juridica"
              target="_blank"
              className="font-medium text-primary underline-offset-2 hover:underline"
            >
              Consulte nossa Declaração Técnica e Base Legal
            </Link>
            {" · "}
            <a
              href="/api/public/contracts/legal-validity-pdf?download=1"
              download
              className="font-medium text-primary underline-offset-2 hover:underline"
            >
              Baixar PDF
            </a>
          </p>
          {session.document.originalSha256 ? (
            <p className="font-mono text-[10px]">
              Hash SHA-256 do documento: {session.document.originalSha256}
            </p>
          ) : null}
        </footer>
      </div>
    </div>
  );
}
