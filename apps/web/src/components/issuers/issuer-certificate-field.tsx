"use client";

import { useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  CopyIcon,
  DownloadIcon,
  EyeIcon,
  EyeOffIcon,
  FileKey2Icon,
  FolderOpenIcon,
  Trash2Icon,
  UploadIcon,
  XIcon,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  downloadIssuerCertificate,
  fetchIssuerCertificatePassword,
  removeIssuerCertificate,
  uploadIssuerCertificate,
  validateIssuerCertificate,
} from "@/lib/certificate-file-upload";
import { formatDate } from "@/lib/format-currency";

type IssuerCertificateFieldProps = {
  issuerId: string;
  fileName?: string | null;
  uploadedAt?: Date | string | null;
  expiresAt?: Date | string | null;
  expiryStatus?: "valid" | "expiring_soon" | "expired" | null;
  subjectCn?: string | null;
  canManageCredentials: boolean;
};

function formatFileSize(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1).replace(".", ",")} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(2).replace(".", ",")} MB`;
}

export function IssuerCertificateField({
  issuerId,
  fileName,
  uploadedAt,
  expiresAt,
  expiryStatus,
  subjectCn,
  canManageCredentials,
}: IssuerCertificateFieldProps) {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [storedPassword, setStoredPassword] = useState<string | null>(null);
  const [showStoredPassword, setShowStoredPassword] = useState(false);
  const [revealingPassword, setRevealingPassword] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [shareMessage, setShareMessage] = useState<string | null>(null);

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    setError(null);
    setSuccessMessage(null);
    setShareMessage(null);

    const file = event.target.files?.[0] ?? null;
    if (!file) {
      return;
    }

    const validationError = validateIssuerCertificate(file);
    if (validationError) {
      setError(validationError);
      setSelectedFile(null);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
      return;
    }

    setSelectedFile(file);
  };

  const handleClearSelectedFile = () => {
    setSelectedFile(null);
    setError(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    setSuccessMessage(null);
    setShareMessage(null);

    if (!selectedFile) {
      setError("Importe um arquivo .pfx ou .p12 antes de enviar");
      return;
    }

    const validationError = validateIssuerCertificate(selectedFile);
    if (validationError) {
      setError(validationError);
      return;
    }

    if (!password.trim()) {
      setError("Informe a senha do certificado");
      return;
    }

    setUploading(true);
    try {
      await uploadIssuerCertificate(issuerId, selectedFile, password);
      setSelectedFile(null);
      setPassword("");
      setShowPassword(false);
      setStoredPassword(null);
      setShowStoredPassword(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
      setSuccessMessage("Certificado digital validado e salvo com sucesso.");
      router.refresh();
    } catch (err) {
      // Mantém selectedFile para permitir corrigir apenas a senha sem precisar reimportar o arquivo
      setError(err instanceof Error ? err.message : "Falha no envio do certificado");
    } finally {
      setUploading(false);
    }
  };

  const handleRemove = async () => {
    setRemoving(true);
    setError(null);
    setSuccessMessage(null);
    setShareMessage(null);
    try {
      await removeIssuerCertificate(issuerId);
      setStoredPassword(null);
      setShowStoredPassword(false);
      setSuccessMessage("Certificado removido.");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha ao remover certificado");
    } finally {
      setRemoving(false);
    }
  };

  const handleToggleStoredPassword = async () => {
    setError(null);
    setShareMessage(null);

    if (showStoredPassword) {
      setShowStoredPassword(false);
      setStoredPassword(null);
      return;
    }

    setRevealingPassword(true);
    try {
      const revealed = await fetchIssuerCertificatePassword(issuerId);
      setStoredPassword(revealed);
      setShowStoredPassword(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível obter a senha");
    } finally {
      setRevealingPassword(false);
    }
  };

  const handleCopyStoredPassword = async () => {
    if (!storedPassword) {
      return;
    }

    try {
      await navigator.clipboard.writeText(storedPassword);
      setShareMessage("Senha copiada para a área de transferência");
    } catch {
      setError("Não foi possível copiar a senha");
    }
  };

  const handleDownload = async () => {
    if (!fileName) {
      return;
    }

    setDownloading(true);
    setError(null);
    setShareMessage(null);
    try {
      await downloadIssuerCertificate(issuerId, fileName);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível baixar o certificado");
    } finally {
      setDownloading(false);
    }
  };

  const expiresDate = expiresAt ? new Date(expiresAt) : null;
  const isExpired = expiryStatus === "expired";
  const isExpiringSoon = expiryStatus === "expiring_soon";
  const canSubmit = Boolean(selectedFile) && password.trim().length > 0 && !uploading && !removing;

  return (
    <div className="space-y-4 rounded-lg border bg-card p-4">
      <div>
        <h3 className="text-base font-semibold">Certificado digital A1</h3>
        <p className="text-sm text-muted-foreground">
          Arquivo .pfx criptografado no armazenamento seguro. Necessário para emissão de NFS-e.
        </p>
      </div>

      {fileName ? (
        <div className="space-y-1 text-sm">
          <p>
            <span className="font-medium">Arquivo:</span> {fileName}
          </p>
          {subjectCn ? (
            <p>
              <span className="font-medium">Titular:</span> {subjectCn}
            </p>
          ) : null}
          {uploadedAt ? (
            <p>
              <span className="font-medium">Enviado em:</span> {formatDate(new Date(uploadedAt))}
            </p>
          ) : null}
          {expiresDate ? (
            <p
              className={
                isExpired
                  ? "font-medium text-destructive"
                  : isExpiringSoon
                    ? "text-amber-700"
                    : undefined
              }
            >
              <span className="font-medium">Validade:</span> {formatDate(expiresDate)}
              {isExpired ? " (expirado)" : isExpiringSoon ? " (expira em breve)" : ""}
            </p>
          ) : null}
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">Nenhum certificado configurado.</p>
      )}

      {fileName && canManageCredentials ? (
        <div className="space-y-3 rounded-md border bg-muted/30 p-3">
          <div>
            <p className="text-sm font-medium">Compartilhar com contador</p>
            <p className="text-xs text-muted-foreground">
              Restrito a administradores. Baixe o arquivo .pfx e revele a senha para enviar com
              segurança a quem precisar.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={downloading}
              onClick={() => void handleDownload()}
            >
              <DownloadIcon className="mr-2 size-4" />
              {downloading ? "Baixando..." : "Baixar certificado"}
            </Button>
          </div>

          <div className="space-y-2">
            <Label htmlFor="stored-certificate-password">Senha salva</Label>
            <div className="flex gap-2">
              <div className="relative min-w-0 flex-1">
                <Input
                  id="stored-certificate-password"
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
                  aria-label={showStoredPassword ? "Ocultar senha salva" : "Mostrar senha salva"}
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
                  <CopyIcon className="mr-2 size-4" />
                  Copiar
                </Button>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}

      {canManageCredentials ? (
        <form
          onSubmit={(event) => void handleSubmit(event)}
          className="space-y-4 rounded-md border bg-muted/20 p-3"
        >
          <div>
            <p className="text-sm font-medium">
              {fileName ? "Substituir certificado" : "Importar novo certificado"}
            </p>
            <p className="text-xs text-muted-foreground">
              1. Importe o arquivo .pfx/.p12 · 2. Informe a senha · 3. Clique em enviar para
              validar o CNPJ e salvar.
            </p>
          </div>

          <div className="space-y-2">
            <Label htmlFor="certificate-file">Arquivo do certificado (.pfx ou .p12)</Label>
            <input
              ref={fileInputRef}
              id="certificate-file"
              type="file"
              accept=".pfx,.p12"
              className="hidden"
              onChange={handleFileChange}
            />
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={uploading || removing}
                onClick={() => fileInputRef.current?.click()}
              >
                <FolderOpenIcon className="mr-2 size-4" />
                {selectedFile ? "Trocar arquivo" : "Importar arquivo"}
              </Button>

              {selectedFile ? (
                <div className="flex min-w-0 items-center gap-2 rounded-md border bg-background px-3 py-1.5 text-sm">
                  <FileKey2Icon className="size-4 shrink-0 text-muted-foreground" />
                  <span className="max-w-[240px] truncate font-medium">{selectedFile.name}</span>
                  <span className="shrink-0 text-xs text-muted-foreground">
                    ({formatFileSize(selectedFile.size)})
                  </span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    className="size-6 text-muted-foreground"
                    aria-label="Remover arquivo selecionado"
                    disabled={uploading}
                    onClick={handleClearSelectedFile}
                  >
                    <XIcon className="size-3.5" />
                  </Button>
                </div>
              ) : (
                <span className="text-xs text-muted-foreground">Nenhum arquivo selecionado</span>
              )}
            </div>
          </div>

          <div className="max-w-md space-y-2">
            <Label htmlFor="certificate-password">Senha do certificado</Label>
            <div className="relative">
              <Input
                id="certificate-password"
                type={showPassword ? "text" : "password"}
                value={password}
                onChange={(event) => {
                  setPassword(event.target.value);
                  if (error) setError(null);
                }}
                placeholder="Digite a senha do arquivo .pfx/.p12"
                autoComplete="new-password"
                disabled={uploading || removing}
                className="pr-10"
              />
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                className="absolute top-1/2 right-1 -translate-y-1/2 text-muted-foreground"
                aria-label={showPassword ? "Ocultar senha" : "Mostrar senha"}
                onClick={() => setShowPassword((current) => !current)}
              >
                {showPassword ? <EyeOffIcon /> : <EyeIcon />}
              </Button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button type="submit" disabled={!canSubmit}>
              <UploadIcon className="mr-2 size-4" />
              {uploading
                ? "Validando e enviando..."
                : fileName
                  ? "Substituir certificado"
                  : "Enviar certificado"}
            </Button>

            {fileName ? (
              <Button
                type="button"
                variant="outline"
                disabled={uploading || removing}
                onClick={() => void handleRemove()}
              >
                <Trash2Icon className="mr-2 size-4" />
                {removing ? "Removendo..." : "Remover certificado"}
              </Button>
            ) : null}
          </div>
        </form>
      ) : (
        <p className="rounded-md border bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
          Apenas administradores da empresa podem importar, substituir, baixar ou visualizar a
          senha do certificado digital.
        </p>
      )}

      {successMessage ? (
        <p className="text-sm text-emerald-700 dark:text-emerald-400">{successMessage}</p>
      ) : null}
      {shareMessage ? <p className="text-sm text-muted-foreground">{shareMessage}</p> : null}
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
    </div>
  );
}
