import type { TiptapDocJson } from "@/server/db/schema/contract-templates";

export type ContractVariableGroup =
  | "emissor"
  | "cliente"
  | "contrato"
  | "comercial"
  | "documento"
  | "tabelas";

export type ContractVariableDefinition = {
  key: string;
  label: string;
  group: ContractVariableGroup;
  description: string;
  sampleValue: string;
  isBlock?: boolean;
};

export const CONTRACT_VARIABLE_GROUP_LABELS: Record<ContractVariableGroup, string> = {
  emissor: "Contratada (Empresa / Emissor)",
  cliente: "Contratante (Cliente)",
  contrato: "Contrato Financeiro",
  comercial: "Proposta / Pedido / Reajuste",
  documento: "Documento & Datas",
  tabelas: "Tabelas Dinâmicas",
};

export const CONTRACT_VARIABLE_CATALOG: readonly ContractVariableDefinition[] = [
  // Emissor / Contratada
  {
    key: "emissor.razao_social",
    label: "Razão Social da Contratada",
    group: "emissor",
    description: "Razão social do emissor vinculado ou da empresa",
    sampleValue: "Fácila Tecnologia e Serviços Ltda.",
  },
  {
    key: "emissor.nome_fantasia",
    label: "Nome Fantasia da Contratada",
    group: "emissor",
    description: "Nome fantasia da empresa contratada",
    sampleValue: "Fácila Serviços",
  },
  {
    key: "emissor.cnpj",
    label: "CNPJ da Contratada",
    group: "emissor",
    description: "CNPJ formatado da empresa contratada",
    sampleValue: "12.345.678/0001-99",
  },
  {
    key: "emissor.ie",
    label: "Inscrição Estadual (Contratada)",
    group: "emissor",
    description: "Inscrição estadual do emissor",
    sampleValue: "Isento",
  },
  {
    key: "emissor.im",
    label: "Inscrição Municipal (Contratada)",
    group: "emissor",
    description: "Inscrição municipal do emissor",
    sampleValue: "123456-7",
  },
  {
    key: "emissor.endereco_completo",
    label: "Endereço Completo (Contratada)",
    group: "emissor",
    description: "Logradouro, número, bairro, cidade/UF e CEP",
    sampleValue: "Av. Paulista, 1000, Bela Vista, São Paulo/SP, CEP 01310-100",
  },
  {
    key: "emissor.cidade_uf",
    label: "Cidade/UF (Contratada)",
    group: "emissor",
    description: "Cidade e estado do emissor",
    sampleValue: "São Paulo/SP",
  },
  {
    key: "emissor.email",
    label: "E-mail (Contratada)",
    group: "emissor",
    description: "E-mail institucional da contratada",
    sampleValue: "contato@empresa.com.br",
  },
  {
    key: "emissor.telefone",
    label: "Telefone (Contratada)",
    group: "emissor",
    description: "Telefone principal da contratada",
    sampleValue: "(11) 3000-0000",
  },
  {
    key: "empresa.representante_nome",
    label: "Representante Legal (Contratada)",
    group: "emissor",
    description: "Nome do representante configurado em Configurações de Contratos",
    sampleValue: "Carlos Eduardo Mendes",
  },
  {
    key: "empresa.representante_cpf",
    label: "CPF do Representante (Contratada)",
    group: "emissor",
    description: "CPF formatado do representante legal da empresa",
    sampleValue: "123.456.789-00",
  },
  {
    key: "empresa.representante_cargo",
    label: "Cargo do Representante (Contratada)",
    group: "emissor",
    description: "Cargo do representante legal da contratada",
    sampleValue: "Sócio Administrador",
  },

  // Cliente / Contratante
  {
    key: "cliente.nome",
    label: "Nome do Cliente",
    group: "cliente",
    description: "Nome principal do cliente cadastrado",
    sampleValue: "Comércio Exemplo Ltda.",
  },
  {
    key: "cliente.razao_social",
    label: "Razão Social / Nome Completo",
    group: "cliente",
    description: "Razão social (PJ) ou nome completo (PF)",
    sampleValue: "Comércio Exemplo de Equipamentos Ltda.",
  },
  {
    key: "cliente.nome_fantasia",
    label: "Nome Fantasia do Cliente",
    group: "cliente",
    description: "Nome fantasia (ou nome do cliente)",
    sampleValue: "Exemplo Comércio",
  },
  {
    key: "cliente.documento",
    label: "CPF/CNPJ do Cliente",
    group: "cliente",
    description: "Documento fiscal formatado do cliente",
    sampleValue: "98.765.432/0001-10",
  },
  {
    key: "cliente.ie",
    label: "Inscrição Estadual (Cliente)",
    group: "cliente",
    description: "Inscrição estadual cadastrada no cliente",
    sampleValue: "110.220.330.440",
  },
  {
    key: "cliente.email",
    label: "E-mail do Cliente",
    group: "cliente",
    description: "E-mail principal do cliente",
    sampleValue: "financeiro@cliente.com.br",
  },
  {
    key: "cliente.telefone",
    label: "Telefone do Cliente",
    group: "cliente",
    description: "Telefone cadastrado do cliente",
    sampleValue: "(11) 99999-0000",
  },
  {
    key: "cliente.endereco_completo",
    label: "Endereço Completo do Cliente",
    group: "cliente",
    description: "Endereço principal formatado do cliente",
    sampleValue: "Rua das Flores, 250, Centro, Campinas/SP, CEP 13010-000",
  },
  {
    key: "cliente.cidade_uf",
    label: "Cidade/UF do Cliente",
    group: "cliente",
    description: "Cidade e UF do endereço principal do cliente",
    sampleValue: "Campinas/SP",
  },
  {
    key: "cliente.contato_principal_nome",
    label: "Contato Principal (CRM)",
    group: "cliente",
    description: "Nome do contato principal vinculado no CRM",
    sampleValue: "Mariana Silva",
  },
  {
    key: "cliente.contato_principal_cargo",
    label: "Cargo do Contato Principal",
    group: "cliente",
    description: "Cargo do contato principal no CRM",
    sampleValue: "Diretora Administrativa",
  },

  // Contrato Financeiro
  {
    key: "contrato.nome",
    label: "Nome do Contrato",
    group: "contrato",
    description: "Título/identificação do contrato no ERP",
    sampleValue: "Manutenção Preventiva e Monitoramento 24h",
  },
  {
    key: "contrato.descricao",
    label: "Objeto / Descrição do Contrato",
    group: "contrato",
    description: "Descrição detalhada do contrato",
    sampleValue: "Prestação de serviços contínuos de suporte técnico e manutenção preventiva.",
  },
  {
    key: "contrato.valor",
    label: "Valor Atual do Contrato",
    group: "contrato",
    description: "Valor formatado em reais (R$)",
    sampleValue: "R$ 1.850,00",
  },
  {
    key: "contrato.valor_extenso",
    label: "Valor por Extenso",
    group: "contrato",
    description: "Valor do contrato escrito por extenso em português",
    sampleValue: "um mil, oitocentos e cinquenta reais",
  },
  {
    key: "contrato.valor_original",
    label: "Valor Original do Contrato",
    group: "contrato",
    description: "Valor inicial antes de reajustes",
    sampleValue: "R$ 1.650,00",
  },
  {
    key: "contrato.valor_anual_estimado",
    label: "Valor Anual Estimado",
    group: "contrato",
    description: "Projeção de 12 meses conforme ciclo de cobrança",
    sampleValue: "R$ 22.200,00",
  },
  {
    key: "contrato.ciclo",
    label: "Ciclo de Cobrança",
    group: "contrato",
    description: "Mensal, Trimestral, Semestral, Anual ou Única",
    sampleValue: "Mensal",
  },
  {
    key: "contrato.dia_vencimento",
    label: "Dia de Vencimento",
    group: "contrato",
    description: "Dia do mês para vencimento da cobrança",
    sampleValue: "10",
  },
  {
    key: "contrato.forma_pagamento",
    label: "Forma de Pagamento",
    group: "contrato",
    description: "Boleto, Pix, Transferência, Cartão, etc.",
    sampleValue: "Boleto Bancário",
  },
  {
    key: "contrato.data_inicio",
    label: "Data de Início",
    group: "contrato",
    description: "Data de início de vigência do contrato",
    sampleValue: "01/01/2027",
  },
  {
    key: "contrato.data_fim",
    label: "Data de Término",
    group: "contrato",
    description: "Data de encerramento da vigência (ou prazo indeterminado)",
    sampleValue: "31/12/2027",
  },
  {
    key: "contrato.prazo_meses",
    label: "Prazo em Meses",
    group: "contrato",
    description: "Prazo de vigência em meses",
    sampleValue: "12 meses",
  },
  {
    key: "contrato.renovacao_automatica",
    label: "Renovação Automática",
    group: "contrato",
    description: "Texto descritivo se há renovação automática",
    sampleValue: "renovado automaticamente por períodos iguais e sucessivos",
  },
  {
    key: "contrato.indice_reajuste",
    label: "Índice de Reajuste",
    group: "contrato",
    description: "IPCA, IGPM, INPC ou Fixo",
    sampleValue: "IPCA",
  },
  {
    key: "contrato.mes_reajuste",
    label: "Mês de Reajuste",
    group: "contrato",
    description: "Mês anual de reajuste do contrato",
    sampleValue: "Janeiro",
  },
  {
    key: "contrato.multa_condicoes",
    label: "Condições de Multa Rescisória",
    group: "contrato",
    description: "Texto da cláusula de multa cadastrado no contrato",
    sampleValue: "Multa compensatória de 30% sobre as parcelas vincendas em caso de rescisão antecipada.",
  },
  {
    key: "contrato.banco_dados",
    label: "Dados Bancários para Pagamento",
    group: "contrato",
    description: "Banco, agência e conta vinculados ao contrato",
    sampleValue: "Banco Inter (077) · Ag. 0001 · Conta 123456-7",
  },

  // Comercial (Proposta / Pedido / Reajuste)
  {
    key: "proposta.codigo",
    label: "Código da Proposta (CRM)",
    group: "comercial",
    description: "Código da proposta comercial vinculada",
    sampleValue: "PROP-0042-v1",
  },
  {
    key: "proposta.total_avulso",
    label: "Valor Avulso da Proposta",
    group: "comercial",
    description: "Investimento avulso total da proposta",
    sampleValue: "R$ 4.500,00",
  },
  {
    key: "proposta.total_mrr",
    label: "Valor Recorrente (MRR) da Proposta",
    group: "comercial",
    description: "Mensalidade recorrente total da proposta",
    sampleValue: "R$ 1.850,00",
  },
  {
    key: "proposta.prazo_entrega",
    label: "Prazo de Entrega / Execução",
    group: "comercial",
    description: "Condição de prazo definida na proposta",
    sampleValue: "Até 10 dias úteis após assinatura",
  },
  {
    key: "proposta.garantia",
    label: "Garantia (Proposta)",
    group: "comercial",
    description: "Termo de garantia informado na proposta",
    sampleValue: "12 meses para equipamentos e 90 dias para instalação",
  },
  {
    key: "proposta.escopo",
    label: "Escopo / Diagnóstico da Proposta",
    group: "comercial",
    description: "Resumo técnico levantado na proposta",
    sampleValue: "Instalação de 8 câmeras IP, NVR 16 canais e monitoramento remoto.",
  },
  {
    key: "pedido.numero",
    label: "Número do Pedido de Venda",
    group: "comercial",
    description: "Número sequencial do pedido vinculado",
    sampleValue: "Pedido #1024",
  },
  {
    key: "pedido.total",
    label: "Valor Total do Pedido",
    group: "comercial",
    description: "Valor líquido total do pedido de venda",
    sampleValue: "R$ 12.400,00",
  },
  {
    key: "reajuste.valor_anterior",
    label: "Valor Anterior (Reajuste)",
    group: "comercial",
    description: "Valor antes do último reajuste",
    sampleValue: "R$ 1.650,00",
  },
  {
    key: "reajuste.novo_valor",
    label: "Novo Valor (Reajuste)",
    group: "comercial",
    description: "Novo valor após o reajuste aplicado",
    sampleValue: "R$ 1.850,00",
  },
  {
    key: "reajuste.percentual",
    label: "Percentual Aplicado (Reajuste)",
    group: "comercial",
    description: "Percentual de variação do reajuste",
    sampleValue: "12,12%",
  },
  {
    key: "reajuste.indice",
    label: "Índice Utilizado (Reajuste)",
    group: "comercial",
    description: "Índice econômico aplicado no aditivo",
    sampleValue: "IPCA",
  },
  {
    key: "reajuste.data_vigencia",
    label: "Vigência do Reajuste",
    group: "comercial",
    description: "Data de entrada em vigor do novo valor",
    sampleValue: "01/02/2027",
  },

  // Documento & Datas
  {
    key: "documento.codigo",
    label: "Código do Documento",
    group: "documento",
    description: "Código sequencial único (ex.: CTR-2026-0001)",
    sampleValue: "CTR-2026-0001",
  },
  {
    key: "data.hoje",
    label: "Data Atual (DD/MM/AAAA)",
    group: "documento",
    description: "Data da emissão no formato brasileiro",
    sampleValue: "13/12/2026",
  },
  {
    key: "data.hoje_extenso",
    label: "Data Atual por Extenso",
    group: "documento",
    description: "Ex.: 13 de dezembro de 2026",
    sampleValue: "13 de dezembro de 2026",
  },
  {
    key: "foro.cidade_uf",
    label: "Foro (Cidade/UF)",
    group: "documento",
    description: "Comarca padrão configurada pela empresa",
    sampleValue: "São Paulo/SP",
  },

  // Tabelas Dinâmicas
  {
    key: "tabela.ativos_comodato",
    label: "Tabela: Equipamentos / Ativos em Comodato",
    group: "tabelas",
    description: "Insere tabela automática com os equipamentos vinculados ao contrato (marca, modelo, nº de série)",
    sampleValue: "[Tabela de Equipamentos Vinculados]",
    isBlock: true,
  },
  {
    key: "tabela.planos_preventivos",
    label: "Tabela: Planos de Manutenção Preventiva",
    group: "tabelas",
    description: "Insere tabela com as rotinas preventivas inclusas no contrato",
    sampleValue: "[Tabela de Planos Preventivos]",
    isBlock: true,
  },
  {
    key: "tabela.itens_proposta",
    label: "Tabela: Itens da Proposta Comercial",
    group: "tabelas",
    description: "Insere tabela com produtos e serviços da proposta CRM vinculada",
    sampleValue: "[Tabela de Itens da Proposta]",
    isBlock: true,
  },
  {
    key: "tabela.itens_pedido",
    label: "Tabela: Itens do Pedido de Venda",
    group: "tabelas",
    description: "Insere tabela com produtos, quantidades e valores do pedido de venda",
    sampleValue: "[Tabela de Itens do Pedido]",
    isBlock: true,
  },
  {
    key: "tabela.reajustes",
    label: "Tabela: Histórico de Reajustes",
    group: "tabelas",
    description: "Insere tabela com histórico de reajustes aplicados ao contrato",
    sampleValue: "[Tabela de Histórico de Reajustes]",
    isBlock: true,
  },
  {
    key: "bloco.assinaturas",
    label: "Bloco: Quadro de Assinaturas",
    group: "tabelas",
    description: "Insere linhas formais de assinatura das partes (Contratada e Contratante)",
    sampleValue: "[Quadro de Assinaturas]",
    isBlock: true,
  },
] as const;

export type ContractRenderTable = {
  headers: string[];
  rows: string[][];
  emptyText: string;
};

export type ContractRenderContext = {
  variables: Record<string, string>;
  flags: Record<string, boolean>;
  tables: Record<string, ContractRenderTable>;
  company: {
    name: string;
    legalName: string | null;
    document: string | null;
    email: string | null;
    phone: string | null;
    logoUrl: string | null;
  };
};

// --- Conversão de valores monetários para extenso (PT-BR) ---

const UNITS = [
  "",
  "um",
  "dois",
  "três",
  "quatro",
  "cinco",
  "seis",
  "sete",
  "oito",
  "nove",
];

const TEENS = [
  "dez",
  "onze",
  "doze",
  "treze",
  "quatorze",
  "quinze",
  "dezesseis",
  "dezessete",
  "dezoito",
  "dezenove",
];

const TENS = [
  "",
  "",
  "vinte",
  "trinta",
  "quarenta",
  "cinquenta",
  "sessenta",
  "setenta",
  "oitenta",
  "noventa",
];

const HUNDREDS = [
  "",
  "cento",
  "duzentos",
  "trezentos",
  "quatrocentos",
  "quinhentos",
  "seiscentos",
  "setecentos",
  "oitocentos",
  "novecentos",
];

function chunkToWords(n: number): string {
  if (n === 0) return "";
  if (n === 100) return "cem";
  const parts: string[] = [];
  const h = Math.floor(n / 100);
  const rem = n % 100;
  if (h > 0) parts.push(HUNDREDS[h]!);
  if (rem >= 10 && rem <= 19) {
    parts.push(TEENS[rem - 10]!);
  } else {
    const t = Math.floor(rem / 10);
    const u = rem % 10;
    if (t > 0) parts.push(TENS[t]!);
    if (u > 0) parts.push(UNITS[u]!);
  }
  return parts.join(" e ");
}

function integerToWordsPtBr(num: number): string {
  if (num === 0) return "zero";
  const scales: Array<[number, string, string]> = [
    [1_000_000_000, "bilhão", "bilhões"],
    [1_000_000, "milhão", "milhões"],
    [1_000, "mil", "mil"],
    [1, "", ""],
  ];

  const parts: Array<{ value: number; text: string }> = [];
  let remaining = Math.floor(Math.abs(num));

  for (const [divisor, singular, plural] of scales) {
    const group = Math.floor(remaining / divisor);
    if (group > 0) {
      remaining %= divisor;
      if (divisor === 1_000) {
        parts.push({
          value: group * divisor,
          text: group === 1 ? "mil" : `${chunkToWords(group)} mil`,
        });
      } else if (divisor === 1) {
        parts.push({ value: group, text: chunkToWords(group) });
      } else {
        parts.push({
          value: group * divisor,
          text: `${chunkToWords(group)} ${group === 1 ? singular : plural}`,
        });
      }
    }
  }

  if (parts.length === 1) return parts[0]!.text;
  const last = parts[parts.length - 1]!;
  const head = parts.slice(0, -1).map((p) => p.text);
  const joinWithE = last.value < 100 || last.value % 100 === 0;
  return `${head.join(", ")}${joinWithE ? " e " : ", "}${last.text}`;
}

export function currencyToExtensivePtBr(amount: number): string {
  if (!Number.isFinite(amount) || amount < 0) return "zero reais";
  const totalCents = Math.round(amount * 100);
  const reais = Math.floor(totalCents / 100);
  const cents = totalCents % 100;

  const segments: string[] = [];
  if (reais > 0) {
    const needsDe = reais >= 1_000_000 && reais % 1_000_000 === 0;
    const label = reais === 1 ? "real" : needsDe ? "de reais" : "reais";
    segments.push(`${integerToWordsPtBr(reais)} ${label}`);
  }
  if (cents > 0) {
    segments.push(`${integerToWordsPtBr(cents)} ${cents === 1 ? "centavo" : "centavos"}`);
  }
  if (segments.length === 0) return "zero reais";
  return segments.join(" e ");
}

const MONTHS_PT_BR = [
  "janeiro",
  "fevereiro",
  "março",
  "abril",
  "maio",
  "junho",
  "julho",
  "agosto",
  "setembro",
  "outubro",
  "novembro",
  "dezembro",
];

export function formatDateExtensivePtBr(date: Date): string {
  const day = date.getDate();
  const month = MONTHS_PT_BR[date.getMonth()] ?? "";
  const year = date.getFullYear();
  return `${day} de ${month} de ${year}`;
}

export function formatDateShortPtBr(date: Date | null | undefined): string {
  if (!date) return "—";
  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(date));
}

export function formatCurrencyPtBr(value: number | string | null | undefined): string {
  const n = Number(value ?? 0);
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
  }).format(Number.isFinite(n) ? n : 0);
}

export function maskCpfForPublic(cpf: string | null | undefined): string {
  if (!cpf) return "Não informado";
  const d = cpf.replace(/\D/g, "");
  if (d.length === 11) {
    return `***.${d.slice(3, 6)}.${d.slice(6, 9)}-**`;
  }
  if (d.length === 14) {
    return `${d.slice(0, 2)}.***.***/${d.slice(8, 12)}-**`;
  }
  return "***";
}

export function maskEmailForPublic(email: string | null | undefined): string {
  if (!email) return "***";
  const [local, domain] = email.split("@");
  if (!local || !domain) return "***";
  const visible = local.slice(0, Math.min(2, local.length));
  return `${visible}${"*".repeat(Math.max(2, local.length - visible.length))}@${domain}`;
}

export function buildSampleRenderContext(): ContractRenderContext {
  const variables: Record<string, string> = {};
  for (const def of CONTRACT_VARIABLE_CATALOG) {
    if (!def.isBlock) {
      variables[def.key] = def.sampleValue;
    }
  }
  return {
    variables,
    flags: {
      possui_multa: true,
      possui_ativos: true,
      possui_planos_preventivos: true,
      renovacao_automatica: true,
      cliente_pj: true,
    },
    tables: {
      "tabela.ativos_comodato": {
        headers: ["Equipamento", "Marca / Modelo", "Nº de Série", "Regime"],
        rows: [
          ["Câmera IP Bullet 4MP", "Intelbras VIP 3430 B", "SN-2026-0001", "Comodato"],
          ["Gravador NVR 16 Canais", "Intelbras NVD 3316", "SN-2026-0002", "Comodato"],
        ],
        emptyText: "Nenhum equipamento em comodato vinculado a este contrato.",
      },
      "tabela.planos_preventivos": {
        headers: ["Plano Preventivo", "Frequência", "Dia Base", "Observações"],
        rows: [["Revisão Geral CFTV", "Trimestral", "Dia 10", "Limpeza de lentes e teste de gravação"]],
        emptyText: "Nenhum plano de manutenção preventiva vinculado.",
      },
      "tabela.itens_proposta": {
        headers: ["Descrição", "Qtd", "Unitário", "Total", "Modalidade"],
        rows: [
          ["Implantação e configuração", "1 UN", "R$ 4.500,00", "R$ 4.500,00", "Avulso"],
          ["Monitoramento e Suporte 24h", "1 MÊS", "R$ 1.850,00", "R$ 1.850,00", "Mensal"],
        ],
        emptyText: "Nenhum item de proposta vinculado.",
      },
      "tabela.itens_pedido": {
        headers: ["SKU", "Produto", "Qtd", "Unitário", "Total"],
        rows: [["CAM-001", "Câmera IP 4MP", "4 UN", "R$ 650,00", "R$ 2.600,00"]],
        emptyText: "Nenhum item de pedido vinculado.",
      },
      "tabela.reajustes": {
        headers: ["Vigência", "Índice", "Percentual", "Valor Anterior", "Novo Valor"],
        rows: [["01/01/2027", "IPCA", "+4,83%", "R$ 1.650,00", "R$ 1.729,70"]],
        emptyText: "Nenhum reajuste aplicado até o momento.",
      },
    },
    company: {
      name: "Fácila Serviços",
      legalName: "Fácila Tecnologia e Serviços Ltda.",
      document: "12.345.678/0001-99",
      email: "contato@empresa.com.br",
      phone: "(11) 3000-0000",
      logoUrl: null,
    },
  };
}

// --- Resolução de Tiptap JSON com variáveis, condicionais e tabelas dinâmicas ---

const INLINE_VAR_REGEX = /\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/g;
const CONDITIONAL_REGEX = /\{\{#se\s+([a-zA-Z0-9_.-]+)\s*\}\}([\s\S]*?)\{\{\/se\}\}/g;

function buildTableNode(table: ContractRenderTable): Record<string, unknown> {
  if (table.rows.length === 0) {
    return {
      type: "paragraph",
      content: [
        {
          type: "text",
          marks: [{ type: "italic" }],
          text: table.emptyText,
        },
      ],
    };
  }

  const headerRow = {
    type: "tableRow",
    content: table.headers.map((h) => ({
      type: "tableHeader",
      content: [
        {
          type: "paragraph",
          content: [{ type: "text", marks: [{ type: "bold" }], text: h }],
        },
      ],
    })),
  };

  const dataRows = table.rows.map((cells) => ({
    type: "tableRow",
    content: cells.map((cell) => ({
      type: "tableCell",
      content: [
        {
          type: "paragraph",
          content: cell ? [{ type: "text", text: cell }] : [],
        },
      ],
    })),
  }));

  return {
    type: "table",
    content: [headerRow, ...dataRows],
  };
}

function buildSignaturesBlockNodes(context: ContractRenderContext): Array<Record<string, unknown>> {
  const contractorName =
    context.variables["emissor.razao_social"] || context.company.legalName || context.company.name;
  const contractorDoc = context.variables["emissor.cnpj"] || context.company.document || "";
  const clientName =
    context.variables["cliente.razao_social"] || context.variables["cliente.nome"] || "CONTRATANTE";
  const clientDoc = context.variables["cliente.documento"] || "";
  const city = context.variables["foro.cidade_uf"] || context.variables["emissor.cidade_uf"] || "";
  const todayExt = context.variables["data.hoje_extenso"] || formatDateExtensivePtBr(new Date());

  return [
    {
      type: "paragraph",
      attrs: { textAlign: "left" },
      content: [
        {
          type: "text",
          text: city ? `${city}, ${todayExt}.` : `${todayExt}.`,
        },
      ],
    },
    {
      type: "table",
      content: [
        {
          type: "tableRow",
          content: [
            {
              type: "tableCell",
              content: [
                {
                  type: "paragraph",
                  attrs: { textAlign: "center" },
                  content: [{ type: "text", text: "________________________________________" }],
                },
                {
                  type: "paragraph",
                  attrs: { textAlign: "center" },
                  content: [{ type: "text", marks: [{ type: "bold" }], text: "CONTRATADA" }],
                },
                {
                  type: "paragraph",
                  attrs: { textAlign: "center" },
                  content: [{ type: "text", text: contractorName }],
                },
                ...(contractorDoc
                  ? [
                      {
                        type: "paragraph",
                        attrs: { textAlign: "center" },
                        content: [{ type: "text", text: `CNPJ: ${contractorDoc}` }],
                      },
                    ]
                  : []),
              ],
            },
            {
              type: "tableCell",
              content: [
                {
                  type: "paragraph",
                  attrs: { textAlign: "center" },
                  content: [{ type: "text", text: "________________________________________" }],
                },
                {
                  type: "paragraph",
                  attrs: { textAlign: "center" },
                  content: [{ type: "text", marks: [{ type: "bold" }], text: "CONTRATANTE" }],
                },
                {
                  type: "paragraph",
                  attrs: { textAlign: "center" },
                  content: [{ type: "text", text: clientName }],
                },
                ...(clientDoc
                  ? [
                      {
                        type: "paragraph",
                        attrs: { textAlign: "center" },
                        content: [{ type: "text", text: `CPF/CNPJ: ${clientDoc}` }],
                      },
                    ]
                  : []),
              ],
            },
          ],
        },
      ],
    },
  ];
}

function replaceInlineText(raw: string, context: ContractRenderContext): string {
  const afterConditionals = raw.replace(CONDITIONAL_REGEX, (_full, flagKey: string, inner: string) => {
    const cleanKey = flagKey.trim();
    const truthy =
      context.flags[cleanKey] ??
      Boolean(context.variables[cleanKey] && context.variables[cleanKey] !== "—");
    return truthy ? inner : "";
  });

  return afterConditionals.replace(INLINE_VAR_REGEX, (full, key: string) => {
    const value = context.variables[key];
    return value !== undefined ? value : full;
  });
}

function getStandaloneBlockKey(node: Record<string, unknown>): string | null {
  if (node.type !== "paragraph") return null;
  const content = Array.isArray(node.content)
    ? (node.content as Array<Record<string, unknown>>)
    : [];
  const meaningful = content.filter(
    (c) => !(c.type === "text" && typeof c.text === "string" && c.text.trim() === ""),
  );
  if (meaningful.length !== 1) return null;
  const single = meaningful[0]!;
  if (single.type === "contractVariable") {
    const attrs = single.attrs as { key?: string } | undefined;
    if (attrs?.key && (attrs.key.startsWith("tabela.") || attrs.key === "bloco.assinaturas")) {
      return attrs.key;
    }
  }
  if (single.type === "text" && typeof single.text === "string") {
    const match = single.text.trim().match(/^\{\{\s*(tabela\.[a-z0-9_]+|bloco\.assinaturas)\s*\}\}$/);
    if (match?.[1]) return match[1];
  }
  return null;
}

function resolveNodeList(
  nodes: Array<Record<string, unknown>>,
  context: ContractRenderContext,
): Array<Record<string, unknown>> {
  const output: Array<Record<string, unknown>> = [];

  for (const node of nodes) {
    const blockKey = getStandaloneBlockKey(node);
    if (blockKey) {
      if (blockKey === "bloco.assinaturas") {
        output.push(...buildSignaturesBlockNodes(context));
        continue;
      }
      const table = context.tables[blockKey];
      if (table) {
        output.push(buildTableNode(table));
        continue;
      }
    }

    if (node.type === "contractVariable") {
      const attrs = node.attrs as { key?: string; label?: string } | undefined;
      const key = attrs?.key ?? "";
      const resolved = context.variables[key];
      output.push({
        type: "text",
        text: resolved !== undefined ? resolved : `{{${key}}}`,
      });
      continue;
    }

    if (node.type === "text" && typeof node.text === "string") {
      const text = replaceInlineText(node.text, context);
      if (text.length > 0) {
        output.push({ ...node, text });
      }
      continue;
    }

    if (Array.isArray(node.content)) {
      const resolvedChildren = resolveNodeList(
        node.content as Array<Record<string, unknown>>,
        context,
      );
      output.push({
        ...node,
        content: resolvedChildren,
      });
      continue;
    }

    output.push(node);
  }

  return output;
}

export function resolveTiptapDocWithContext(
  doc: TiptapDocJson,
  context: ContractRenderContext,
): TiptapDocJson {
  const nodes = Array.isArray(doc.content) ? doc.content : [];
  return {
    type: "doc",
    content: resolveNodeList(nodes, context),
  };
}

// --- Renderização HTML segura (para preview no editor e visualização no portal público) ---

function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function renderMarks(text: string, marks?: Array<{ type: string }>): string {
  let html = escapeHtml(text);
  if (!marks || marks.length === 0) return html;
  for (const mark of marks) {
    if (mark.type === "bold") html = `<strong>${html}</strong>`;
    else if (mark.type === "italic") html = `<em>${html}</em>`;
    else if (mark.type === "underline") html = `<u>${html}</u>`;
    else if (mark.type === "strike") html = `<s>${html}</s>`;
    else if (mark.type === "code") html = `<code>${html}</code>`;
  }
  return html;
}

function renderNodeToHtml(node: Record<string, unknown>): string {
  const type = String(node.type ?? "");
  const attrs = (node.attrs ?? {}) as Record<string, unknown>;
  const children = Array.isArray(node.content)
    ? (node.content as Array<Record<string, unknown>>).map(renderNodeToHtml).join("")
    : "";

  const align =
    typeof attrs.textAlign === "string" &&
    ["left", "center", "right", "justify"].includes(attrs.textAlign)
      ? ` style="text-align:${attrs.textAlign}"`
      : "";

  switch (type) {
    case "doc":
      return children;
    case "text":
      return renderMarks(
        String(node.text ?? ""),
        Array.isArray(node.marks) ? (node.marks as Array<{ type: string }>) : undefined,
      );
    case "contractVariable": {
      const label = String(attrs.label || attrs.key || "variável");
      return `<span class="inline-flex items-center rounded bg-sky/40 px-1.5 py-0.5 font-mono text-xs text-navy">{{${escapeHtml(label)}}}</span>`;
    }
    case "hardBreak":
      return "<br />";
    case "paragraph":
      return `<p${align}>${children || "&nbsp;"}</p>`;
    case "heading": {
      const level = Math.min(3, Math.max(1, Number(attrs.level ?? 2)));
      return `<h${level}${align}>${children}</h${level}>`;
    }
    case "bulletList":
      return `<ul>${children}</ul>`;
    case "orderedList":
      return `<ol>${children}</ol>`;
    case "listItem":
      return `<li>${children}</li>`;
    case "blockquote":
      return `<blockquote>${children}</blockquote>`;
    case "horizontalRule":
      return "<hr />";
    case "table":
      return `<table><tbody>${children}</tbody></table>`;
    case "tableRow":
      return `<tr>${children}</tr>`;
    case "tableHeader":
      return `<th>${children}</th>`;
    case "tableCell":
      return `<td>${children}</td>`;
    default:
      return children;
  }
}

export function renderTiptapDocToSafeHtml(doc: TiptapDocJson | null | undefined): string {
  if (!doc || !Array.isArray(doc.content)) return "";
  return renderNodeToHtml(doc as unknown as Record<string, unknown>);
}
