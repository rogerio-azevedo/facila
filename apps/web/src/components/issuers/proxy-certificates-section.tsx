"use client";

import { useRef, useState, useTransition, type ChangeEvent, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  CopyIcon,
  DownloadIcon,
  EyeIcon,
  EyeOffIcon,
  FileKey2Icon,
  FolderOpenIcon,
  PencilIcon,
  PlusIcon,
  RefreshCwIcon,
  ShieldCheckIcon,
  Trash2Icon,
  XIcon,
} from "lucide-react";

import { updateProxyCertificateAction } from "@/actions/proxy-certificates";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  formatProxyDocumentDisplay,
  type CertificateExpiryStatus,
} from "@/lib/certificate-cnpj";
import { validateIssuerCertificate } from "@/lib/certificate-file-upload";
import { formatDate } from "@/lib/format-currency";
import {
  createProxyCertificateUpload,
  downloadProxyCertificate,
  fetchProxyCertificatePassword,
  removeProxyCertificate,
  replaceProxyCertificateFile,
} from "@/lib/proxy-certificate-file-upload";
import {
  proxyCertificateHolderTypeLabels,
  proxyCertificateStatusLabels,
} from "@/schemas/proxy-certificates";

export type ProxyCertificateCardItem = {
  id: string;
  label: string;
  holderType: "cpf" | "cnpj";
  holderDocument: string;
  holderName: string;
  certificateFileName: string;
  certificateUploadedAt: string;
  certificateExpiresAt: string;
  certificateExpiryStatus: CertificateExpiryStatus | null;
  certificateSubjectCn: string;
  status: "active" | "inactive";
  delegatedCount: number;
};

type ProxyCertificatesSectionProps = {
  certificates: ProxyCertificateCardItem[];
  canManageCredentials: boolean;
};

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1).replace(".", ",")} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2).replace(".", ",")} MB`;
}

export function ProxyCertificatesSection({
  certificates,
  canManageCredentials,
}: ProxyCertificatesSectionProps) {
  const router = useRouter();
  const [feedback, setFeedback] = useState<{ tone: "success" | "error"; text: string } | null>(
    null,
  );

  // Create dialog state
  const [createOpen, setCreateOpen] = useState(false);
  const createFileInputRef = useRef<HTMLInputElement | null>(null);
  const [createLabel, setCreateLabel] = useState("");
  const [createFile, setCreateFile] = useState<File | null>(null);
  const [createPassword, setCreatePassword] = useState("");
  const [showCreatePassword, setShowCreatePassword] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [createUploading, setCreateUploading] = useState(false);

  // Replace .pfx dialog state
  const [replacingCert, setReplacingCert] = useState<ProxyCertificateCardItem | null>(null);
  const replaceFileInputRef = useRef<HTMLInputElement | null>(null);
  const [replaceFile, setReplaceFile] = useState<File | null>(null);
  const [replacePassword, setReplacePassword] = useState("");
  const [showReplacePassword, setShowReplacePassword] = useState(false);
  const [replaceError, setReplaceError] = useState<string | null>(null);
  const [replaceUploading, setReplaceUploading] = useState(false);

  // Edit label/status dialog state
  const [editingCert, setEditingCert] = useState<ProxyCertificateCardItem | null>(null);
  const [editLabel, setEditLabel] = useState("");
  const [editStatus, setEditStatus] = useState<"active" | "inactive">("active");
  const [editError, setEditError] = useState<string | null>(null);
  const [editPending, startEditTransition] = useTransition();

  // Share (download / password) dialog state
  const [sharingCert, setSharingCert] = useState<ProxyCertificateCardItem | null>(null);
  const [storedPassword, setStoredPassword] = useState<string | null>(null);
  const [showStoredPassword, setShowStoredPassword] = useState(false);
  const [revealingPassword, setRevealingPassword] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [shareFeedback, setShareFeedback] = useState<string | null>(null);
  const [shareError, setShareError] = useState<string | null>(null);

  // Delete dialog state
  const [deletingCert, setDeletingCert] = useState<ProxyCertificateCardItem | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  function resetCreateDialog() {
    setCreateLabel("");
    setCreateFile(null);
    setCreatePassword("");
    setShowCreatePassword(false);
    setCreateError(null);
    if (createFileInputRef.current) {
      createFileInputRef.current.value = "";
    }
  }

  function handleCreateFileChange(event: ChangeEvent<HTMLInputElement>) {
    setCreateError(null);
    const file = event.target.files?.[0] ?? null;
    if (!file) return;
    const validationError = validateIssuerCertificate(file);
    if (validationError) {
      setCreateError(validationError);
      setCreateFile(null);
      if (createFileInputRef.current) createFileInputRef.current.value = "";
      return;
    }
    setCreateFile(file);
  }

  async function handleCreateSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCreateError(null);

    if (!createFile) {
      setCreateError("Importe um arquivo .pfx ou .p12 antes de enviar.");
      return;
    }
    if (!createPassword.trim()) {
      setCreateError("Informe a senha do certificado.");
      return;
    }

    setCreateUploading(true);
    try {
      const created = await createProxyCertificateUpload({
        file: createFile,
        password: createPassword,
        label: createLabel,
      });
      setCreateOpen(false);
      resetCreateDialog();
      setFeedback({
        tone: "success",
        text: `Certificado ${proxyCertificateHolderTypeLabels[created.holderType]} "${created.label}" cadastrado e pronto para uso em procurações.`,
      });
      router.refresh();
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : "Falha ao cadastrar certificado.");
    } finally {
      setCreateUploading(false);
    }
  }

  function openReplaceDialog(cert: ProxyCertificateCardItem) {
    setReplacingCert(cert);
    setReplaceFile(null);
    setReplacePassword("");
    setShowReplacePassword(false);
    setReplaceError(null);
    if (replaceFileInputRef.current) replaceFileInputRef.current.value = "";
  }

  function handleReplaceFileChange(event: ChangeEvent<HTMLInputElement>) {
    setReplaceError(null);
    const file = event.target.files?.[0] ?? null;
    if (!file) return;
    const validationError = validateIssuerCertificate(file);
    if (validationError) {
      setReplaceError(validationError);
      setReplaceFile(null);
      if (replaceFileInputRef.current) replaceFileInputRef.current.value = "";
      return;
    }
    setReplaceFile(file);
  }

  async function handleReplaceSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!replacingCert) return;
    setReplaceError(null);

    if (!replaceFile) {
      setReplaceError("Importe o novo arquivo .pfx ou .p12.");
      return;
    }
    if (!replacePassword.trim()) {
      setReplaceError("Informe a senha do novo certificado.");
      return;
    }

    setReplaceUploading(true);
    try {
      await replaceProxyCertificateFile(replacingCert.id, replaceFile, replacePassword);
      const label = replacingCert.label;
      setReplacingCert(null);
      setReplaceFile(null);
      setReplacePassword("");
      setFeedback({
        tone: "success",
        text: `Certificado A1 de "${label}" substituído com sucesso.`,
      });
      router.refresh();
    } catch (err) {
      setReplaceError(err instanceof Error ? err.message : "Falha ao substituir certificado.");
    } finally {
      setReplaceUploading(false);
    }
  }

  function openEditDialog(cert: ProxyCertificateCardItem) {
    setEditingCert(cert);
    setEditLabel(cert.label);
    setEditStatus(cert.status);
    setEditError(null);
  }

  function handleEditSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editingCert) return;
    setEditError(null);

    const certId = editingCert.id;
    startEditTransition(async () => {
      const result = await updateProxyCertificateAction(certId, {
        label: editLabel,
        status: editStatus,
      });
      if (!result.success) {
        setEditError(result.message ?? "Não foi possível atualizar o procurador.");
        return;
      }
      setEditingCert(null);
      setFeedback({ tone: "success", text: "Dados do procurador atualizados." });
      router.refresh();
    });
  }

  function openShareDialog(cert: ProxyCertificateCardItem) {
    setSharingCert(cert);
    setStoredPassword(null);
    setShowStoredPassword(false);
    setShareFeedback(null);
    setShareError(null);
  }

  async function handleToggleStoredPassword() {
    if (!sharingCert) return;
    setShareError(null);
    setShareFeedback(null);

    if (showStoredPassword) {
      setShowStoredPassword(false);
      setStoredPassword(null);
      return;
    }

    setRevealingPassword(true);
    try {
      const pwd = await fetchProxyCertificatePassword(sharingCert.id);
      setStoredPassword(pwd);
      setShowStoredPassword(true);
    } catch (err) {
      setShareError(err instanceof Error ? err.message : "Não foi possível obter a senha.");
    } finally {
      setRevealingPassword(false);
    }
  }

  async function handleCopyStoredPassword() {
    if (!storedPassword) return;
    try {
      await navigator.clipboard.writeText(storedPassword);
      setShareFeedback("Senha copiada para a área de transferência.");
    } catch {
      setShareError("Não foi possível copiar a senha.");
    }
  }

  async function handleDownloadCert() {
    if (!sharingCert) return;
    setDownloading(true);
    setShareError(null);
    setShareFeedback(null);
    try {
      await downloadProxyCertificate(sharingCert.id, sharingCert.certificateFileName);
    } catch (err) {
      setShareError(err instanceof Error ? err.message : "Não foi possível baixar o certificado.");
    } finally {
      setDownloading(false);
    }
  }

  async function handleConfirmDelete() {
    if (!deletingCert) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await removeProxyCertificate(deletingCert.id);
      const label = deletingCert.label;
      setDeletingCert(null);
      setFeedback({ tone: "success", text: `Procurador "${label}" removido.` });
      router.refresh();
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : "Falha ao remover procurador.");
    } finally {
      setDeleting(false);
    }
  }

  return (
    <section id="procuradores" className="space-y-3 rounded-lg border bg-card p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <ShieldCheckIcon className="size-4 text-primary" />
            <h2 className="text-base font-semibold">
              Procuradores — Certificados A1 (e-CPF / e-CNPJ)
            </h2>
          </div>
          <p className="text-sm text-muted-foreground">
            Cadastre o certificado digital A1 de contadores (e-CPF) ou procuradores (e-CNPJ) para
            emitir NFS-e por procuração eletrônica RFB (serviço 00233) em nome das empresas
            cadastradas acima, sem precisar cadastrar pessoa física como emissor.
          </p>
        </div>

        {canManageCredentials ? (
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => {
              resetCreateDialog();
              setCreateOpen(true);
            }}
          >
            <PlusIcon className="mr-1.5 size-4" />
            Adicionar procurador (A1)
          </Button>
        ) : null}
      </div>

      {certificates.length === 0 ? (
        <div className="rounded-md border border-dashed bg-muted/20 px-4 py-5 text-sm text-muted-foreground">
          Nenhum certificado de procurador cadastrado ainda. Se você é contador(a) com{" "}
          <strong className="text-foreground">e-CPF A1</strong> ou escritório com{" "}
          <strong className="text-foreground">e-CNPJ A1</strong> e possui procuração RFB de empresas
          clientes, adicione seu arquivo <code className="font-mono text-xs">.pfx/.p12</code> aqui.
        </div>
      ) : (
        <div className="divide-y rounded-md border">
          {certificates.map((cert) => {
            const isExpired = cert.certificateExpiryStatus === "expired";
            const isExpiringSoon = cert.certificateExpiryStatus === "expiring_soon";
            const expiryText = isExpired
              ? `Expirado em ${formatDate(new Date(cert.certificateExpiresAt))}`
              : isExpiringSoon
                ? `Expira em ${formatDate(new Date(cert.certificateExpiresAt))}`
                : `Válido até ${formatDate(new Date(cert.certificateExpiresAt))}`;

            return (
              <div
                key={cert.id}
                className="flex flex-wrap items-center justify-between gap-3 px-3 py-3 text-sm"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium text-foreground">{cert.label}</span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                        cert.holderType === "cpf"
                          ? "bg-blue-100 text-blue-900 dark:bg-blue-950/60 dark:text-blue-300"
                          : "bg-secondary text-secondary-foreground"
                      }`}
                    >
                      {proxyCertificateHolderTypeLabels[cert.holderType]}
                    </span>
                    {cert.status === "inactive" ? (
                      <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
                        {proxyCertificateStatusLabels.inactive}
                      </span>
                    ) : null}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {cert.holderType === "cpf" ? "CPF" : "CNPJ"}{" "}
                    <span className="font-mono text-foreground">
                      {formatProxyDocumentDisplay(cert.holderType, cert.holderDocument)}
                    </span>{" "}
                    · Titular: {cert.holderName}
                  </p>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                    <span
                      className={
                        isExpired
                          ? "font-medium text-destructive"
                          : isExpiringSoon
                            ? "font-medium text-amber-700 dark:text-amber-400"
                            : "text-muted-foreground"
                      }
                    >
                      {expiryText}
                    </span>
                    <span className="text-muted-foreground">
                      {cert.delegatedCount > 0
                        ? `Usado por ${cert.delegatedCount} emissor(es)`
                        : "Nenhum emissor vinculado"}
                    </span>
                  </div>
                </div>

                {canManageCredentials ? (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => openReplaceDialog(cert)}
                    >
                      <RefreshCwIcon className="mr-1.5 size-3.5" />
                      Substituir .pfx
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => openEditDialog(cert)}
                    >
                      <PencilIcon className="mr-1.5 size-3.5" />
                      Editar
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      title="Baixar arquivo ou revelar senha"
                      onClick={() => openShareDialog(cert)}
                    >
                      <DownloadIcon className="size-4" />
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={cert.delegatedCount > 0}
                      title={
                        cert.delegatedCount > 0
                          ? "Desvincule os emissores antes de excluir"
                          : "Excluir certificado"
                      }
                      onClick={() => {
                        setDeleteError(null);
                        setDeletingCert(cert);
                      }}
                    >
                      <Trash2Icon className="size-4 text-destructive" />
                    </Button>
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      )}

      {feedback ? (
        <p
          className={`text-sm ${
            feedback.tone === "success"
              ? "text-emerald-700 dark:text-emerald-400"
              : "text-destructive"
          }`}
        >
          {feedback.text}
        </p>
      ) : null}

      {/* Modal: Adicionar certificado procurador */}
      <Dialog
        open={createOpen}
        onOpenChange={(open) => {
          if (!createUploading) {
            setCreateOpen(open);
            if (!open) resetCreateDialog();
          }
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Adicionar certificado de procurador (A1)</DialogTitle>
            <DialogDescription>
              Envie o arquivo <code className="font-mono text-xs">.pfx</code> ou{" "}
              <code className="font-mono text-xs">.p12</code> de um{" "}
              <strong>e-CPF A1</strong> (ex.: contador) ou <strong>e-CNPJ A1</strong>. O CPF/CNPJ,
              titular e validade serão extraídos automaticamente.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={(e) => void handleCreateSubmit(e)} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="proxy-cert-label">Identificação (opcional)</Label>
              <Input
                id="proxy-cert-label"
                value={createLabel}
                onChange={(e) => setCreateLabel(e.target.value)}
                placeholder="Ex.: Graciela Contadora (e-CPF)"
                disabled={createUploading}
              />
              <p className="text-xs text-muted-foreground">
                Se deixar em branco, usaremos o nome do titular do certificado.
              </p>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="proxy-cert-file">Arquivo do certificado (.pfx ou .p12) *</Label>
              <input
                ref={createFileInputRef}
                id="proxy-cert-file"
                type="file"
                accept=".pfx,.p12"
                className="hidden"
                onChange={handleCreateFileChange}
              />
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  disabled={createUploading}
                  onClick={() => createFileInputRef.current?.click()}
                >
                  <FolderOpenIcon className="mr-2 size-4" />
                  {createFile ? "Trocar arquivo" : "Importar arquivo"}
                </Button>
                {createFile ? (
                  <div className="flex min-w-0 items-center gap-1.5 rounded-md border bg-background px-2.5 py-1 text-xs">
                    <FileKey2Icon className="size-3.5 shrink-0 text-muted-foreground" />
                    <span className="max-w-[180px] truncate font-medium">{createFile.name}</span>
                    <span className="shrink-0 text-muted-foreground">
                      ({formatFileSize(createFile.size)})
                    </span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      className="size-5"
                      disabled={createUploading}
                      onClick={() => {
                        setCreateFile(null);
                        if (createFileInputRef.current) createFileInputRef.current.value = "";
                      }}
                    >
                      <XIcon className="size-3" />
                    </Button>
                  </div>
                ) : (
                  <span className="text-xs text-muted-foreground">Nenhum arquivo selecionado</span>
                )}
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="proxy-cert-password">Senha do certificado *</Label>
              <div className="relative">
                <Input
                  id="proxy-cert-password"
                  type={showCreatePassword ? "text" : "password"}
                  value={createPassword}
                  onChange={(e) => {
                    setCreatePassword(e.target.value);
                    if (createError) setCreateError(null);
                  }}
                  placeholder="Digite a senha do arquivo .pfx/.p12"
                  autoComplete="new-password"
                  disabled={createUploading}
                  className="pr-10"
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  className="absolute top-1/2 right-1 -translate-y-1/2 text-muted-foreground"
                  onClick={() => setShowCreatePassword((v) => !v)}
                >
                  {showCreatePassword ? <EyeOffIcon /> : <EyeIcon />}
                </Button>
              </div>
            </div>

            {createError ? <p className="text-sm text-destructive">{createError}</p> : null}

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                disabled={createUploading}
                onClick={() => setCreateOpen(false)}
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                disabled={createUploading || !createFile || !createPassword.trim()}
              >
                {createUploading ? "Validando e salvando..." : "Validar e cadastrar"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Modal: Substituir/renovar .pfx */}
      <Dialog
        open={replacingCert !== null}
        onOpenChange={(open) => {
          if (!open && !replaceUploading) {
            setReplacingCert(null);
          }
        }}
      >
        <DialogContent className="max-w-md">
          {replacingCert ? (
            <>
              <DialogHeader>
                <DialogTitle>Substituir certificado A1</DialogTitle>
                <DialogDescription>
                  Envie o novo arquivo .pfx/.p12 de{" "}
                  <strong>{replacingCert.label}</strong> (
                  {formatProxyDocumentDisplay(
                    replacingCert.holderType,
                    replacingCert.holderDocument,
                  )}
                  ). Todos os emissores vinculados passarão a usar o novo certificado automaticamente.
                </DialogDescription>
              </DialogHeader>

              <form onSubmit={(e) => void handleReplaceSubmit(e)} className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="replace-proxy-cert-file">Novo arquivo (.pfx ou .p12) *</Label>
                  <input
                    ref={replaceFileInputRef}
                    id="replace-proxy-cert-file"
                    type="file"
                    accept=".pfx,.p12"
                    className="hidden"
                    onChange={handleReplaceFileChange}
                  />
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      disabled={replaceUploading}
                      onClick={() => replaceFileInputRef.current?.click()}
                    >
                      <FolderOpenIcon className="mr-2 size-4" />
                      {replaceFile ? "Trocar arquivo" : "Importar arquivo"}
                    </Button>
                    {replaceFile ? (
                      <span className="max-w-[220px] truncate text-xs font-medium">
                        {replaceFile.name}
                      </span>
                    ) : (
                      <span className="text-xs text-muted-foreground">
                        Nenhum arquivo selecionado
                      </span>
                    )}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="replace-proxy-cert-password">Senha do novo certificado *</Label>
                  <div className="relative">
                    <Input
                      id="replace-proxy-cert-password"
                      type={showReplacePassword ? "text" : "password"}
                      value={replacePassword}
                      onChange={(e) => {
                        setReplacePassword(e.target.value);
                        if (replaceError) setReplaceError(null);
                      }}
                      autoComplete="new-password"
                      disabled={replaceUploading}
                      className="pr-10"
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      className="absolute top-1/2 right-1 -translate-y-1/2 text-muted-foreground"
                      onClick={() => setShowReplacePassword((v) => !v)}
                    >
                      {showReplacePassword ? <EyeOffIcon /> : <EyeIcon />}
                    </Button>
                  </div>
                </div>

                {replaceError ? <p className="text-sm text-destructive">{replaceError}</p> : null}

                <DialogFooter>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={replaceUploading}
                    onClick={() => setReplacingCert(null)}
                  >
                    Cancelar
                  </Button>
                  <Button
                    type="submit"
                    disabled={replaceUploading || !replaceFile || !replacePassword.trim()}
                  >
                    {replaceUploading ? "Validando..." : "Substituir certificado"}
                  </Button>
                </DialogFooter>
              </form>
            </>
          ) : null}
        </DialogContent>
      </Dialog>

      {/* Modal: Editar identificação/status */}
      <Dialog
        open={editingCert !== null}
        onOpenChange={(open) => {
          if (!open && !editPending) {
            setEditingCert(null);
          }
        }}
      >
        <DialogContent className="max-w-md">
          {editingCert ? (
            <>
              <DialogHeader>
                <DialogTitle>Editar procurador</DialogTitle>
                <DialogDescription>
                  Ajuste o nome de exibição ou ative/desative este certificado procurador.
                </DialogDescription>
              </DialogHeader>

              <form onSubmit={handleEditSubmit} className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="edit-proxy-cert-label">Identificação *</Label>
                  <Input
                    id="edit-proxy-cert-label"
                    value={editLabel}
                    onChange={(e) => setEditLabel(e.target.value)}
                    disabled={editPending}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="edit-proxy-cert-status">Status</Label>
                  <Select
                    value={editStatus}
                    onValueChange={(value) => setEditStatus(value as "active" | "inactive")}
                    disabled={editPending}
                  >
                    <SelectTrigger id="edit-proxy-cert-status" className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="active">Ativo</SelectItem>
                      <SelectItem value="inactive">Inativo (bloqueia emissões vinculadas)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                {editError ? <p className="text-sm text-destructive">{editError}</p> : null}

                <DialogFooter>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={editPending}
                    onClick={() => setEditingCert(null)}
                  >
                    Cancelar
                  </Button>
                  <Button type="submit" disabled={editPending || !editLabel.trim()}>
                    {editPending ? "Salvando..." : "Salvar"}
                  </Button>
                </DialogFooter>
              </form>
            </>
          ) : null}
        </DialogContent>
      </Dialog>

      {/* Modal: Baixar / revelar senha */}
      <Dialog
        open={sharingCert !== null}
        onOpenChange={(open) => {
          if (!open) {
            setSharingCert(null);
            setStoredPassword(null);
            setShowStoredPassword(false);
          }
        }}
      >
        <DialogContent className="max-w-md">
          {sharingCert ? (
            <>
              <DialogHeader>
                <DialogTitle>Certificado de {sharingCert.label}</DialogTitle>
                <DialogDescription>
                  Restrito a administradores. Arquivo: {sharingCert.certificateFileName}
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-4">
                <div>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={downloading}
                    onClick={() => void handleDownloadCert()}
                  >
                    <DownloadIcon className="mr-2 size-4" />
                    {downloading ? "Baixando..." : "Baixar arquivo .pfx"}
                  </Button>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="stored-proxy-cert-password">Senha salva</Label>
                  <div className="flex gap-2">
                    <div className="relative min-w-0 flex-1">
                      <Input
                        id="stored-proxy-cert-password"
                        readOnly
                        type={showStoredPassword ? "text" : "password"}
                        value={showStoredPassword && storedPassword ? storedPassword : "••••••••"}
                        className="pr-10 font-mono"
                      />
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        className="absolute top-1/2 right-1 -translate-y-1/2 text-muted-foreground"
                        disabled={revealingPassword}
                        onClick={() => void handleToggleStoredPassword()}
                      >
                        {showStoredPassword ? <EyeOffIcon /> : <EyeIcon />}
                      </Button>
                    </div>
                    {showStoredPassword && storedPassword ? (
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => void handleCopyStoredPassword()}
                      >
                        <CopyIcon className="mr-1.5 size-4" />
                        Copiar
                      </Button>
                    ) : null}
                  </div>
                </div>

                {shareFeedback ? (
                  <p className="text-xs text-emerald-700 dark:text-emerald-400">{shareFeedback}</p>
                ) : null}
                {shareError ? <p className="text-xs text-destructive">{shareError}</p> : null}
              </div>

              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setSharingCert(null)}>
                  Fechar
                </Button>
              </DialogFooter>
            </>
          ) : null}
        </DialogContent>
      </Dialog>

      {/* Modal: Excluir procurador */}
      <Dialog
        open={deletingCert !== null}
        onOpenChange={(open) => {
          if (!open && !deleting) {
            setDeletingCert(null);
          }
        }}
      >
        <DialogContent className="max-w-md">
          {deletingCert ? (
            <>
              <DialogHeader>
                <DialogTitle>Excluir certificado procurador?</DialogTitle>
                <DialogDescription>
                  O certificado de <strong>{deletingCert.label}</strong> será removido
                  permanentemente do armazenamento seguro.
                </DialogDescription>
              </DialogHeader>
              {deleteError ? <p className="text-sm text-destructive">{deleteError}</p> : null}
              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  disabled={deleting}
                  onClick={() => setDeletingCert(null)}
                >
                  Cancelar
                </Button>
                <Button
                  type="button"
                  variant="destructive"
                  disabled={deleting}
                  onClick={() => void handleConfirmDelete()}
                >
                  {deleting ? "Excluindo..." : "Excluir"}
                </Button>
              </DialogFooter>
            </>
          ) : null}
        </DialogContent>
      </Dialog>
    </section>
  );
}
