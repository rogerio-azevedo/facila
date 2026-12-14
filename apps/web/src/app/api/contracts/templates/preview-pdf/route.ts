import { NextResponse } from "next/server";

import { templatePageSettingsSchema, tiptapDocJsonSchema } from "@/schemas/contract-templates";
import { previewTemplateRenderService } from "@/server/contracts/templates-service";
import { AuthError, ForbiddenError, requireCompanyContext } from "@/server/dal/context";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const ctx = await requireCompanyContext();
    const body = (await request.json()) as Record<string, unknown>;

    const parsedDoc = body.contentJson
      ? tiptapDocJsonSchema.safeParse(body.contentJson)
      : null;
    if (parsedDoc && !parsedDoc.success) {
      return NextResponse.json({ error: "Conteúdo do modelo inválido." }, { status: 400 });
    }

    const parsedPage = body.pageSettings
      ? templatePageSettingsSchema.safeParse(body.pageSettings)
      : null;

    const result = await previewTemplateRenderService(ctx, {
      templateId: typeof body.templateId === "string" ? body.templateId : null,
      contentJson: parsedDoc?.success ? parsedDoc.data : null,
      title: typeof body.title === "string" ? body.title : "Prévia de Modelo",
      pageSettings: parsedPage?.success ? parsedPage.data : null,
      contractId: typeof body.contractId === "string" && body.contractId ? body.contractId : null,
      clientId: typeof body.clientId === "string" && body.clientId ? body.clientId : null,
      proposalId: typeof body.proposalId === "string" && body.proposalId ? body.proposalId : null,
      customFields:
        body.customFields && typeof body.customFields === "object"
          ? (body.customFields as Record<string, string>)
          : null,
    });

    if (body.format === "html") {
      return NextResponse.json({ html: result.resolvedHtml }, { status: 200 });
    }

    return new NextResponse(new Uint8Array(result.pdfBuffer), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": 'inline; filename="previa-modelo.pdf"',
        "Cache-Control": "private, no-store",
      },
    });
  } catch (err) {
    if (err instanceof AuthError) {
      return NextResponse.json({ error: "Não autenticado" }, { status: 401 });
    }
    if (err instanceof ForbiddenError) {
      return NextResponse.json({ error: "Sem permissão" }, { status: 403 });
    }
    console.error("[contracts/templates/preview-pdf]", err);
    return NextResponse.json({ error: "Não foi possível gerar a prévia." }, { status: 500 });
  }
}
