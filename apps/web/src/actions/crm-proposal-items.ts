"use server";

// Os itens de proposta são criados atomicamente na versão da proposta por `actions/crm-proposals.ts`.
// Este arquivo preserva o inventário 1:1 da entidade `crm_proposal_items`.
export { listCrmProposalItemsByProposalIds } from "@/server/dal/crm-proposal-items";
