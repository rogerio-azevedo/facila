"use server";

import { listContractDocumentEventsInternal } from "@/server/dal/contract-document-events";
import { ForbiddenError, requireCompanyContext } from "@/server/dal/context";
import { can } from "@/server/policies";

export async function listContractDocumentEventsAction(documentId: string) {
  const ctx = await requireCompanyContext();
  if (!can(ctx, "contract-documents:read") && !can(ctx, "contract-documents:follow-up")) {
    throw new ForbiddenError();
  }
  return listContractDocumentEventsInternal(ctx.companyId, documentId);
}
