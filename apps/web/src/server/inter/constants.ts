import "server-only";

export {
  INTER_BANK_CODE,
  INTER_MIN_CHARGE_AMOUNT,
  INTER_PAID_STATUSES,
  buildInterContaCorrente,
  isInterBankCode,
  maskInterWebhookUrl,
  normalizeBankCode,
  resolveCanonicalInterWebhookUrl,
} from "@/lib/inter-helpers";

export const INTER_DEFAULT_BASE_URL = "https://cdpj.partners.bancointer.com.br";

export const INTER_DEFAULT_COBRANCA_SCOPE =
  "boleto-cobranca.read boleto-cobranca.write";

export const INTER_DEFAULT_FULL_SCOPE =
  "boleto-cobranca.read boleto-cobranca.write extrato.read";

export function getInterPublicAppUrl(): string {
  const explicit =
    process.env.INTER_WEBHOOK_PUBLIC_URL?.trim() ||
    process.env.NEXT_PUBLIC_APP_URL?.trim() ||
    process.env.AUTH_URL?.trim() ||
    process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim() ||
    process.env.VERCEL_URL?.trim();

  if (!explicit) {
    return "http://localhost:3000";
  }

  const withProtocol = /^https?:\/\//i.test(explicit) ? explicit : `https://${explicit}`;
  return withProtocol.replace(/\/$/, "");
}

export function buildInterWebhookUrl(webhookToken: string): string {
  return `${getInterPublicAppUrl()}/api/webhooks/inter/cobranca/${webhookToken}`;
}
