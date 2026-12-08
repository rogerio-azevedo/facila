import { NextResponse } from "next/server";

import {
  clearAccountPayableAttachmentMeta,
  getAccountPayableById,
  updateAccountPayableAttachmentMeta,
} from "@/server/dal/accounts-payable";
import { ForbiddenError } from "@/server/dal/context";
import {
  deletePayableAttachment,
  getPayableAttachmentDownloadUrl,
  uploadPayableAttachment,
} from "@/server/storage/r2-payables";

export const runtime = "nodejs";

type RouteContext = {
  params: Promise<{ id: string }>;
};

function errorResponse(message: string, status: number) {
  return NextResponse.json({ error: message }, { status });
}

export async function POST(request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    const payable = await getAccountPayableById(id);

    if (!payable) {
      return errorResponse("Conta a pagar não encontrada", 404);
    }

    const formData = await request.formData();
    const file = formData.get("file");

    if (!(file instanceof File)) {
      return errorResponse("Arquivo do comprovante/boleto é obrigatório", 400);
    }

    const uploaded = await uploadPayableAttachment({
      companyId: payable.companyId,
      accountPayableId: payable.id,
      file,
      previousKey: payable.attachmentKey,
    });

    await updateAccountPayableAttachmentMeta(payable.id, {
      attachmentKey: uploaded.key,
      attachmentFilename: uploaded.filename,
      attachmentMime: uploaded.mime,
      attachmentSize: uploaded.size,
    });

    return NextResponse.json({
      success: true,
      filename: uploaded.filename,
      mime: uploaded.mime,
      size: uploaded.size,
    });
  } catch (error) {
    if (error instanceof ForbiddenError) {
      return errorResponse("Sem permissão", 403);
    }

    if (error instanceof Error) {
      if (error.message === "file-required") {
        return errorResponse("Arquivo obrigatório", 400);
      }
      if (error.message === "file-too-large") {
        return errorResponse("O arquivo deve ter no máximo 10 MB", 400);
      }
      if (error.message === "file-unsupported-type") {
        return errorResponse("Apenas PDF, PNG, JPG ou WebP são permitidos", 400);
      }
      if (
        error.message === "R2 credentials not configured" ||
        error.message === "R2_BUCKET_NAME not configured"
      ) {
        return errorResponse("Armazenamento R2 não configurado", 503);
      }
    }

    throw error;
  }
}

export async function DELETE(_request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    const payable = await getAccountPayableById(id);

    if (!payable) {
      return errorResponse("Conta a pagar não encontrada", 404);
    }

    if (payable.attachmentKey) {
      try {
        await deletePayableAttachment(payable.attachmentKey);
      } catch {
        // Ignora erro ao remover do R2
      }
    }

    await clearAccountPayableAttachmentMeta(payable.id);

    return NextResponse.json({ success: true });
  } catch (error) {
    if (error instanceof ForbiddenError) {
      return errorResponse("Sem permissão", 403);
    }

    throw error;
  }
}

export async function GET(_request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    const payable = await getAccountPayableById(id);

    if (!payable) {
      return errorResponse("Conta a pagar não encontrada", 404);
    }

    if (!payable.attachmentKey) {
      return errorResponse("Nenhum comprovante ou boleto anexado", 404);
    }

    const url = await getPayableAttachmentDownloadUrl(
      payable.attachmentKey,
      payable.attachmentFilename,
    );
    return NextResponse.redirect(url);
  } catch (error) {
    if (error instanceof ForbiddenError) {
      return errorResponse("Sem permissão", 403);
    }

    if (error instanceof Error) {
      if (
        error.message === "R2 credentials not configured" ||
        error.message === "R2_BUCKET_NAME not configured"
      ) {
        return errorResponse("Armazenamento R2 não configurado", 503);
      }
    }

    throw error;
  }
}
