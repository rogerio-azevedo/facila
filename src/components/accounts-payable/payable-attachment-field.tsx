"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { DownloadIcon, FileTextIcon, ImageIcon, Trash2Icon, UploadIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  removePayableAttachmentFile,
  uploadPayableAttachmentFile,
  validatePayableAttachment,
} from "@/lib/payable-attachment-upload";
import { cn } from "@/lib/utils";

type PayableAttachmentFieldProps = {
  mode: "create" | "edit";
  accountPayableId?: string;
  filename?: string | null;
  mime?: string | null;
  size?: number | null;
  uploadedAt?: Date | string | null;
  pendingFile?: File | null;
  onPendingFileChange?: (file: File | null) => void;
  disabled?: boolean;
};

function formatFileSize(bytes?: number | null): string | null {
  if (!bytes || bytes <= 0) return null;
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function PayableAttachmentField({
  mode,
  accountPayableId,
  filename: initialFilename,
  mime: initialMime,
  size: initialSize,
  uploadedAt: initialUploadedAt,
  pendingFile,
  onPendingFileChange,
  disabled = false,
}: PayableAttachmentFieldProps) {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [filename, setFilename] = useState(initialFilename ?? null);
  const [mime, setMime] = useState(initialMime ?? null);
  const [size, setSize] = useState(initialSize ?? null);
  const [uploadedAt, setUploadedAt] = useState(initialUploadedAt ?? null);
  const [error, setError] = useState<string | null>(null);

  const isCreate = mode === "create";
  const displayName = isCreate ? pendingFile?.name ?? null : filename;
  const displayMime = isCreate ? pendingFile?.type ?? null : mime;
  const displaySize = isCreate ? pendingFile?.size ?? null : size;
  const hasFile = Boolean(displayName);
  const isImage = Boolean(displayMime?.startsWith("image/"));

  const handleFile = async (file: File) => {
    setError(null);

    const validationError = validatePayableAttachment(file);
    if (validationError) {
      setError(validationError);
      return;
    }

    if (isCreate) {
      onPendingFileChange?.(file);
      return;
    }

    if (!accountPayableId) {
      return;
    }

    setUploading(true);
    try {
      await uploadPayableAttachmentFile(accountPayableId, file);
      setFilename(file.name);
      setMime(file.type || null);
      setSize(file.size);
      setUploadedAt(new Date().toISOString());
      onPendingFileChange?.(null);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível enviar o anexo.");
    } finally {
      setUploading(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }
  };

  const handleDownload = () => {
    if (!accountPayableId) return;
    window.open(
      `/api/accounts-payable/${accountPayableId}/attachment`,
      "_blank",
      "noopener,noreferrer",
    );
  };

  const handleRemove = async () => {
    setError(null);

    if (isCreate) {
      onPendingFileChange?.(null);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
      return;
    }

    if (!accountPayableId || !window.confirm("Remover o anexo desta conta a pagar?")) {
      return;
    }

    setRemoving(true);
    try {
      await removePayableAttachmentFile(accountPayableId);
      setFilename(null);
      setMime(null);
      setSize(null);
      setUploadedAt(null);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível remover o anexo.");
    } finally {
      setRemoving(false);
    }
  };

  const uploadedAtLabel =
    !isCreate && uploadedAt ? new Date(uploadedAt).toLocaleString("pt-BR") : null;
  const sizeLabel = formatFileSize(displaySize);

  return (
    <div className="space-y-3">
      <input
        type="file"
        accept="application/pdf,image/png,image/jpeg,image/webp,.pdf,.png,.jpg,.jpeg,.webp"
        ref={fileInputRef}
        className="hidden"
        disabled={disabled || uploading || removing}
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) {
            void handleFile(file);
          }
        }}
      />

      {hasFile ? (
        <div className="flex flex-col gap-3 rounded-lg border bg-muted/30 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 items-start gap-3">
            {isImage ? (
              <ImageIcon className="mt-0.5 size-5 shrink-0 text-primary" />
            ) : (
              <FileTextIcon className="mt-0.5 size-5 shrink-0 text-primary" />
            )}
            <div className="min-w-0">
              <p className="truncate font-medium">{displayName}</p>
              <p className="text-xs text-muted-foreground">
                {[
                  sizeLabel,
                  isCreate
                    ? "Será enviado ao salvar a conta"
                    : uploadedAtLabel
                      ? `Enviado em ${uploadedAtLabel}`
                      : null,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!isCreate ? (
              <Button type="button" variant="outline" size="sm" onClick={handleDownload}>
                <DownloadIcon />
                Abrir / Baixar
              </Button>
            ) : null}
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={disabled || uploading || removing}
              onClick={() => fileInputRef.current?.click()}
            >
              <UploadIcon />
              Substituir
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={disabled || uploading || removing}
              onClick={() => void handleRemove()}
            >
              <Trash2Icon className="text-destructive" />
              Remover
            </Button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          disabled={disabled || uploading}
          onClick={() => fileInputRef.current?.click()}
          onDragEnter={(event) => {
            event.preventDefault();
            event.stopPropagation();
            setIsDragging(true);
          }}
          onDragOver={(event) => {
            event.preventDefault();
            event.stopPropagation();
            setIsDragging(true);
          }}
          onDragLeave={(event) => {
            event.preventDefault();
            event.stopPropagation();
            setIsDragging(false);
          }}
          onDrop={(event) => {
            event.preventDefault();
            event.stopPropagation();
            setIsDragging(false);
            const file = event.dataTransfer.files?.[0];
            if (file) {
              void handleFile(file);
            }
          }}
          className={cn(
            "flex w-full flex-col items-center justify-center gap-2 rounded-lg border border-dashed px-6 py-8 text-center transition-colors",
            isDragging
              ? "border-primary bg-accent/50"
              : "border-input bg-muted/20 hover:border-primary/50 hover:bg-muted/40",
            (disabled || uploading) && "cursor-not-allowed opacity-50",
          )}
        >
          <UploadIcon className="size-7 text-muted-foreground" />
          <div>
            <p className="font-medium">
              {uploading
                ? "Enviando anexo..."
                : "Arraste o boleto, NF ou comprovante aqui ou clique para selecionar"}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              PDF, PNG, JPG ou WebP até 10 MB
              {isCreate ? " — o envio ocorre automaticamente ao salvar" : ""}
            </p>
          </div>
        </button>
      )}

      {error ? <p className="text-sm text-destructive">{error}</p> : null}
    </div>
  );
}
