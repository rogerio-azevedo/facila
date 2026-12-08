import {
  formatCnpjDisplay,
  formatProxyDocumentDisplay,
  type CertificateExpiryStatus,
} from "@/lib/certificate-cnpj";

export type IssuerCertificateMode = "own_a1" | "delegated_issuer" | "platform_proxy";

export type ProxyHolderType = "cpf" | "cnpj";
export type ProxyTargetKind = "issuer" | "certificate";

export type ProxyTargetOption = {
  kind: ProxyTargetKind;
  id: string;
  value: string;
  label: string;
  holderType: ProxyHolderType;
  document: string;
  certificateExpiresAt: string | null;
  certificateExpiryStatus: CertificateExpiryStatus | null;
};

export function encodeProxyTargetValue(kind: ProxyTargetKind, id: string): string {
  return `${kind}:${id}`;
}

export function decodeProxyTargetValue(
  value: string | null | undefined,
): { kind: ProxyTargetKind; id: string } | null {
  if (!value) {
    return null;
  }
  if (value.startsWith("issuer:")) {
    const id = value.slice("issuer:".length);
    return id ? { kind: "issuer", id } : null;
  }
  if (value.startsWith("certificate:")) {
    const id = value.slice("certificate:".length);
    return id ? { kind: "certificate", id } : null;
  }
  return null;
}

export type IssuerProxyStatus =
  | "pending_grant"
  | "pending_acceptance"
  | "active"
  | "expired"
  | "revoked";

export const ISSUER_CERTIFICATE_MODE_LABELS: Record<IssuerCertificateMode, string> = {
  own_a1: "Certificado A1 próprio",
  delegated_issuer: "Procuração Eletrônica RFB (outro emissor)",
  platform_proxy: "Procuração Eletrônica RFB (Facila)",
};

export const ISSUER_PROXY_STATUS_LABELS: Record<IssuerProxyStatus, string> = {
  pending_grant: "Aguardando outorga do MEI",
  pending_acceptance: "Aguardando aceite do procurador",
  active: "Procuração ativa",
  expired: "Procuração expirada",
  revoked: "Procuração revogada",
};

export const MEI_ANNUAL_REVENUE_LIMIT = 81_000;

export function getEffectiveProxyStatus(
  status: IssuerProxyStatus | null | undefined,
  expiresAt: Date | string | null | undefined,
  referenceDate: Date = new Date(),
): IssuerProxyStatus {
  if (!status) {
    return "pending_grant";
  }

  if (status === "active" && expiresAt) {
    const exp = expiresAt instanceof Date ? expiresAt : new Date(expiresAt);
    if (!Number.isNaN(exp.getTime()) && exp.getTime() < referenceDate.getTime()) {
      return "expired";
    }
  }

  return status;
}

export function isProxyExpiringSoon(
  status: IssuerProxyStatus | null | undefined,
  expiresAt: Date | string | null | undefined,
  referenceDate: Date = new Date(),
  withinDays = 30,
): boolean {
  if (getEffectiveProxyStatus(status, expiresAt, referenceDate) !== "active" || !expiresAt) {
    return false;
  }

  const exp = expiresAt instanceof Date ? expiresAt : new Date(expiresAt);
  const diffMs = exp.getTime() - referenceDate.getTime();
  return diffMs >= 0 && diffMs <= withinDays * 24 * 60 * 60 * 1000;
}

export function getLinkedProxyUnavailabilityReason(proxy: {
  status: "active" | "inactive";
  certificateMode: IssuerCertificateMode;
  hasCertificate: boolean;
  certificateExpiryStatus: CertificateExpiryStatus | null;
}): string | null {
  if (proxy.status !== "active") {
    return "está inativo";
  }
  if (proxy.certificateMode !== "own_a1") {
    return "não está configurado com certificado digital A1 próprio";
  }
  if (!proxy.hasCertificate) {
    return "está sem certificado digital A1 configurado";
  }
  if (proxy.certificateExpiryStatus === "expired") {
    return "está com o certificado digital A1 expirado";
  }
  return null;
}

export function getLinkedProxyCertificateUnavailabilityReason(proxy: {
  status: "active" | "inactive";
  certificateExpiryStatus: CertificateExpiryStatus | null;
}): string | null {
  if (proxy.status !== "active") {
    return "está inativo";
  }
  if (proxy.certificateExpiryStatus === "expired") {
    return "está com o certificado digital A1 expirado";
  }
  return null;
}

export type DelegatedReadinessCheckResult =
  | { ok: true }
  | { ok: false; code: string; message: string };

export function validateDelegatedIssuerReadiness(params: {
  issuer: {
    id: string;
    companyId: string;
    certificateMode: IssuerCertificateMode;
    proxyIssuerId: string | null;
    proxyCertificateId?: string | null;
    proxyAuthorizationStatus: IssuerProxyStatus | null;
    proxyAuthorizationExpiresAt: Date | null;
  };
  proxyIssuer?: {
    id: string;
    companyId: string;
    legalName: string;
    status: "active" | "inactive";
    certificateMode: IssuerCertificateMode;
    certificateFileKey: string | null;
    certificatePasswordCiphertext: string | null;
    certificateExpiresAt: Date | null;
  } | null;
  proxyCertificate?: {
    id: string;
    companyId: string;
    label: string;
    holderType: ProxyHolderType;
    holderDocument: string;
    status: "active" | "inactive";
    certificateFileKey: string | null;
    certificatePasswordCiphertext: string | null;
    certificateExpiresAt: Date | null;
  } | null;
  referenceDate?: Date;
}): DelegatedReadinessCheckResult {
  const now = params.referenceDate ?? new Date();

  if (params.issuer.certificateMode === "platform_proxy") {
    return {
      ok: false,
      code: "platform-proxy-not-configured",
      message: "O modo de procuração institucional da plataforma ainda não está ativo.",
    };
  }

  if (params.issuer.certificateMode !== "delegated_issuer") {
    return { ok: true };
  }

  const hasProxyIssuerId = Boolean(params.issuer.proxyIssuerId);
  const hasProxyCertificateId = Boolean(params.issuer.proxyCertificateId);

  if (hasProxyIssuerId && hasProxyCertificateId) {
    return {
      ok: false,
      code: "proxy-ambiguous-target",
      message: "Configuração inválida: selecione apenas um procurador (emissor ou certificado A1).",
    };
  }

  let proxyDisplayName: string;

  if (hasProxyCertificateId) {
    const cert = params.proxyCertificate;
    if (!cert) {
      return {
        ok: false,
        code: "proxy-certificate-not-found",
        message: "Selecione o certificado do procurador (e-CPF ou e-CNPJ A1) antes de emitir.",
      };
    }

    if (cert.companyId !== params.issuer.companyId) {
      return {
        ok: false,
        code: "proxy-cross-company",
        message: "O certificado do procurador deve pertencer à mesma empresa.",
      };
    }

    if (cert.status !== "active") {
      return {
        ok: false,
        code: "proxy-certificate-inactive",
        message: `O certificado procurador "${cert.label}" está inativo.`,
      };
    }

    if (!cert.certificateFileKey || !cert.certificatePasswordCiphertext) {
      return {
        ok: false,
        code: "proxy-certificate-not-configured",
        message: `Configure o arquivo .pfx do procurador "${cert.label}" antes de emitir.`,
      };
    }

    if (cert.certificateExpiresAt && cert.certificateExpiresAt.getTime() < now.getTime()) {
      return {
        ok: false,
        code: "proxy-certificate-expired",
        message: `O certificado digital A1 do procurador "${cert.label}" está expirado. Renove-o antes de emitir.`,
      };
    }

    proxyDisplayName = cert.label;
  } else {
    if (!params.issuer.proxyIssuerId || !params.proxyIssuer) {
      return {
        ok: false,
        code: "proxy-issuer-not-configured",
        message: "Selecione o emissor procurador (dono do certificado A1) antes de emitir.",
      };
    }

    if (params.proxyIssuer.id === params.issuer.id) {
      return {
        ok: false,
        code: "proxy-self-reference",
        message: "Um emissor não pode ser procurador de si mesmo.",
      };
    }

    if (params.proxyIssuer.companyId !== params.issuer.companyId) {
      return {
        ok: false,
        code: "proxy-cross-company",
        message: "O emissor procurador deve pertencer à mesma empresa.",
      };
    }

    if (params.proxyIssuer.certificateMode !== "own_a1") {
      return {
        ok: false,
        code: "proxy-chain-not-allowed",
        message:
          "Procuração em cadeia não é permitida. O procurador precisa possuir certificado digital A1 próprio.",
      };
    }

    if (params.proxyIssuer.status !== "active") {
      return {
        ok: false,
        code: "proxy-issuer-inactive",
        message: `O emissor procurador "${params.proxyIssuer.legalName}" está inativo.`,
      };
    }

    if (
      !params.proxyIssuer.certificateFileKey ||
      !params.proxyIssuer.certificatePasswordCiphertext
    ) {
      return {
        ok: false,
        code: "proxy-certificate-not-configured",
        message: `Configure o certificado digital A1 no emissor procurador "${params.proxyIssuer.legalName}" antes de emitir.`,
      };
    }

    if (
      params.proxyIssuer.certificateExpiresAt &&
      params.proxyIssuer.certificateExpiresAt.getTime() < now.getTime()
    ) {
      return {
        ok: false,
        code: "proxy-certificate-expired",
        message: `O certificado digital A1 do procurador "${params.proxyIssuer.legalName}" está expirado. Renove-o antes de emitir.`,
      };
    }

    proxyDisplayName = params.proxyIssuer.legalName;
  }

  const effectiveStatus = getEffectiveProxyStatus(
    params.issuer.proxyAuthorizationStatus,
    params.issuer.proxyAuthorizationExpiresAt,
    now,
  );

  if (effectiveStatus === "pending_grant") {
    return {
      ok: false,
      code: "proxy-pending-grant",
      message:
        "A procuração eletrônica RFB (serviço 00233 - NFS-e) ainda não foi outorgada pelo contribuinte no portal gov.br.",
    };
  }

  if (effectiveStatus === "pending_acceptance") {
    return {
      ok: false,
      code: "proxy-pending-acceptance",
      message: `A procuração eletrônica ainda aguarda aceite de "${proxyDisplayName}" em Minhas Autorizações de Acesso > Recebidas na Receita Federal.`,
    };
  }

  if (effectiveStatus === "expired") {
    return {
      ok: false,
      code: "proxy-expired",
      message:
        "A procuração eletrônica RFB deste emissor expirou. Renove a autorização no portal da Receita Federal antes de emitir.",
    };
  }

  if (effectiveStatus === "revoked") {
    return {
      ok: false,
      code: "proxy-revoked",
      message:
        "A procuração eletrônica RFB deste emissor foi revogada. Cadastre uma nova autorização ou suba um certificado A1 próprio.",
    };
  }

  return { ok: true };
}

export function buildMeiProxyWhatsappInstructions(params: {
  meiLegalName: string;
  meiCnpj: string;
  proxyLegalName: string;
  proxyCnpj: string;
  proxyHolderType?: ProxyHolderType;
  issuerTaxRegime?: "mei" | "simples_nacional" | "lucro_presumido" | "lucro_real";
}): string {
  const holderType = params.proxyHolderType ?? "cnpj";
  const formattedProxyDocument = formatProxyDocumentDisplay(holderType, params.proxyCnpj);
  const formattedIssuerCnpj = formatCnpjDisplay(params.meiCnpj);
  const isMei = !params.issuerTaxRegime || params.issuerTaxRegime === "mei";
  const issuerEntityLabel = isMei ? "CNPJ do seu MEI" : "CNPJ da sua empresa";
  const proxyDocLabel = holderType === "cpf" ? "CPF do procurador" : "CNPJ do procurador";

  return [
    `Olá! Para emitirmos suas NFS-e pelo sistema sem você precisar comprar certificado digital, faça a procuração gratuita da Receita Federal (leva 2 minutos):`,
    ``,
    `1. Acesse: https://servicos.receitafederal.gov.br`,
    `2. Entre com sua conta *gov.br* (nível Prata ou Ouro).`,
    `3. *IMPORTANTE:* No topo da tela, troque o perfil do seu CPF para o *${issuerEntityLabel}* (${formattedIssuerCnpj} - ${params.meiLegalName}).`,
    `4. Vá em *Controle de Acesso > Minhas Autorizações de Acesso > Concedidas > + Nova Autorização*.`,
    `5. Informe o ${proxyDocLabel}: *${formattedProxyDocument}* (${params.proxyLegalName}).`,
    `6. Defina a validade (recomendado: 2 a 5 anos) e marque *SOMENTE* o serviço: *00233 - NFS-e - Nota Fiscal de Serviços Eletrônica*.`,
    `7. Assine pelo app gov.br e nos avise assim que concluir para fazermos o aceite!`,
  ].join("\n");
}

export type MeiAnnualLimitUsage = {
  total: number;
  limit: number;
  remaining: number;
  percent: number;
  level: "ok" | "warning" | "exceeded";
};

export function computeMeiAnnualLimitUsage(
  authorizedTotal: number,
  limit: number = MEI_ANNUAL_REVENUE_LIMIT,
): MeiAnnualLimitUsage {
  const safeTotal = Number.isFinite(authorizedTotal) && authorizedTotal > 0 ? authorizedTotal : 0;
  const remaining = Math.max(limit - safeTotal, 0);
  const percent = limit > 0 ? Math.round((safeTotal / limit) * 1000) / 10 : 0;
  const level: MeiAnnualLimitUsage["level"] =
    safeTotal > limit ? "exceeded" : percent >= 80 ? "warning" : "ok";

  return {
    total: safeTotal,
    limit,
    remaining,
    percent,
    level,
  };
}

const PROXY_AUTH_ERROR_PATTERN =
  /\b(E0717|E0718|401|403)\b|procura[çc][ãa]o|assinatura|certificado.*n[ãa]o.*autorizad|n[ãa]o.*possui.*permiss[ãa]o|v[íi]nculo/i;

export function enrichDelegatedSefinError(
  rawMessage: string,
  options: { isDelegated: boolean; proxyLegalName?: string; environment?: "homologacao" | "producao" },
): string {
  if (!options.isDelegated || !PROXY_AUTH_ERROR_PATTERN.test(rawMessage)) {
    return rawMessage;
  }

  const proxyName = options.proxyLegalName ?? "o procurador";
  const envHint =
    options.environment === "homologacao"
      ? " Atenção: a Sefin de Homologação (Produção Restrita) pode não sincronizar procurações do e-CAC de Produção em tempo real."
      : "";

  return `${rawMessage} — Emissão por procuração RFB (${proxyName}): confirme se (1) o MEI trocou o perfil para o CNPJ do MEI ao outorgar, (2) selecionou o serviço 00233 - NFS-e, (3) ${proxyName} clicou em Validar/Aceitar na aba Recebidas em servicos.receitafederal.gov.br e (4) a procuração está vigente.${envHint}`;
}
