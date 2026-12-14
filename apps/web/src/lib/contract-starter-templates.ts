import type {
  ContractTemplateCategory,
  ContractTemplateScope,
} from "@/schemas/contract-templates";
import type {
  TemplateCustomFieldDef,
  TemplateDefaultSignerConfig,
  TemplatePageSettings,
  TiptapDocJson,
} from "@/server/db/schema/contract-templates";

export type StarterTemplateSeed = {
  slug: string;
  name: string;
  description: string;
  category: ContractTemplateCategory;
  sourceScope: ContractTemplateScope;
  contentJson: TiptapDocJson;
  customFieldsSchema: TemplateCustomFieldDef[];
  defaultSignersConfig: TemplateDefaultSignerConfig[];
  pageSettingsJson: TemplatePageSettings;
};

function p(
  text: string,
  opts?: { bold?: boolean; align?: "left" | "center" | "right" | "justify" },
): Record<string, unknown> {
  return {
    type: "paragraph",
    attrs: opts?.align ? { textAlign: opts.align } : undefined,
    content: text
      ? [
          {
            type: "text",
            ...(opts?.bold ? { marks: [{ type: "bold" }] } : {}),
            text,
          },
        ]
      : [],
  };
}

function h(level: 1 | 2 | 3, text: string, align?: "left" | "center"): Record<string, unknown> {
  return {
    type: "heading",
    attrs: { level, ...(align ? { textAlign: align } : {}) },
    content: [{ type: "text", text }],
  };
}

const DEFAULT_PAGE_SETTINGS: TemplatePageSettings = {
  showLogo: true,
  showHeader: true,
  showFooter: true,
  showPageNumbers: true,
};

const DEFAULT_TWO_PARTIES_SIGNERS: TemplateDefaultSignerConfig[] = [
  { role: "contractor", roleLabel: "Contratada", source: "company_legal_rep", signOrder: 1 },
  { role: "client", roleLabel: "Contratante", source: "client_primary", signOrder: 2 },
];

export const CONTRACT_STARTER_TEMPLATES: readonly StarterTemplateSeed[] = [
  {
    slug: "prestacao-servicos-recorrentes",
    name: "Contrato de Prestação de Serviços Recorrentes",
    description:
      "Modelo completo para serviços contínuos (mensalidade, SLA, manutenção ou assessoria), com reajuste, multa condicional, planos preventivos e cláusula de assinatura eletrônica.",
    category: "service_contract",
    sourceScope: "contract",
    pageSettingsJson: {
      ...DEFAULT_PAGE_SETTINGS,
      headerSubtitle: "Contrato de Prestação de Serviços",
    },
    customFieldsSchema: [
      {
        key: "representante_cliente_nome",
        label: "Representante legal do cliente (se PJ)",
        type: "text",
        required: false,
        placeholder: "Nome do sócio ou diretor que assina pelo cliente",
      },
      {
        key: "objeto_complementar",
        label: "Detalhamento adicional do escopo (opcional)",
        type: "textarea",
        required: false,
        placeholder: "SLAs, horários de atendimento ou observações específicas",
      },
    ],
    defaultSignersConfig: DEFAULT_TWO_PARTIES_SIGNERS,
    contentJson: {
      type: "doc",
      content: [
        h(1, "CONTRATO DE PRESTAÇÃO DE SERVIÇOS — {{documento.codigo}}", "center"),
        p(
          "Pelo presente instrumento particular de prestação de serviços, as partes abaixo qualificadas celebram o presente contrato, que se regerá pelas cláusulas e condições a seguir:",
          { align: "justify" },
        ),
        p(
          "CONTRATADA: {{emissor.razao_social}}, inscrita no CNPJ sob o nº {{emissor.cnpj}}, com sede em {{emissor.endereco_completo}}, e-mail {{emissor.email}}, neste ato representada por {{empresa.representante_nome}}, {{empresa.representante_cargo}}.",
          { align: "justify" },
        ),
        p(
          "CONTRATANTE: {{cliente.razao_social}}, inscrita no CPF/CNPJ sob o nº {{cliente.documento}}, com endereço em {{cliente.endereco_completo}}, e-mail {{cliente.email}}, telefone {{cliente.telefone}}.",
          { align: "justify" },
        ),
        h(2, "CLÁUSULA 1ª — DO OBJETO"),
        p(
          "1.1. O presente contrato tem como objeto a prestação dos serviços de {{contrato.nome}} pela CONTRATADA em favor da CONTRATANTE, compreendendo: {{contrato.descricao}}",
          { align: "justify" },
        ),
        p("{{#se custom.objeto_complementar}}1.2. Escopo complementar: {{custom.objeto_complementar}}{{/se}}", {
          align: "justify",
        }),
        p(
          "{{#se possui_planos_preventivos}}1.3. Os planos de manutenção preventiva inclusos neste contrato seguem a programação abaixo:{{/se}}",
          { align: "justify" },
        ),
        p("{{tabela.planos_preventivos}}"),
        h(2, "CLÁUSULA 2ª — DO PREÇO, FORMA DE PAGAMENTO E REAJUSTE"),
        p(
          "2.1. Pelos serviços contratados, a CONTRATANTE pagará à CONTRATADA o valor de {{contrato.valor}} ({{contrato.valor_extenso}}), com periodicidade {{contrato.ciclo}}, vencimento todo dia {{contrato.dia_vencimento}} de cada mês, mediante {{contrato.forma_pagamento}}.",
          { align: "justify" },
        ),
        p(
          "2.2. O valor contratual será reajustado anualmente, no mês de {{contrato.mes_reajuste}}, pela variação positiva acumulada do índice {{contrato.indice_reajuste}} ou outro índice oficial que venha a substituí-lo.",
          { align: "justify" },
        ),
        p(
          "2.3. O atraso no pagamento acarretará atualização monetária, multa moratória de 2% (dois por cento) e juros de 1% (um por cento) ao mês, pro rata die, sem prejuízo da suspensão temporária dos serviços após notificação.",
          { align: "justify" },
        ),
        h(2, "CLÁUSULA 3ª — DA VIGÊNCIA E RESCISÃO"),
        p(
          "3.1. Este contrato entra em vigor em {{contrato.data_inicio}} e vigorará até {{contrato.data_fim}} ({{contrato.prazo_meses}}), sendo {{contrato.renovacao_automatica}} salvo manifestação expressa em contrário com antecedência mínima de 30 (trinta) dias.",
          { align: "justify" },
        ),
        p("{{#se possui_multa}}3.2. Multa rescisória: {{contrato.multa_condicoes}}{{/se}}", {
          align: "justify",
        }),
        h(2, "CLÁUSULA 4ª — DA CONFIDENCIALIDADE E LGPD"),
        p(
          "4.1. As partes comprometem-se a manter sigilo sobre todas as informações técnicas, comerciais e operacionais a que tiverem acesso e a tratar quaisquer dados pessoais em estrita conformidade com a Lei nº 13.709/2018 (LGPD).",
          { align: "justify" },
        ),
        h(2, "CLÁUSULA 5ª — DA VALIDADE DA ASSINATURA ELETRÔNICA E TÍTULO EXECUTIVO"),
        p(
          "5.1. As partes reconhecem expressamente a veracidade, autenticidade, integridade e plena eficácia jurídica da assinatura eletrônica aposta neste instrumento por meio da plataforma Fácila ERP, nos termos do art. 10, § 2º, da Medida Provisória nº 2.200-2/2001 e da Lei nº 14.063/2020, constituindo o presente instrumento título executivo extrajudicial independentemente da assinatura de testemunhas, conforme art. 784, § 4º, do Código de Processo Civil (Lei nº 14.620/2023).",
          { align: "justify" },
        ),
        h(2, "CLÁUSULA 6ª — DO FORO"),
        p(
          "6.1. Fica eleito o foro da comarca de {{foro.cidade_uf}}, com renúncia expressa a qualquer outro, por mais privilegiado que seja, para dirimir quaisquer controvérsias oriundas deste contrato.",
          { align: "justify" },
        ),
        p(
          "E, por estarem assim justas e contratadas, as partes assinam eletronicamente o presente instrumento para que produza seus jurídicos e legais efeitos.",
          { align: "justify" },
        ),
        p("{{bloco.assinaturas}}"),
      ],
    },
  },
  {
    slug: "termo-comodato-equipamentos",
    name: "Termo de Comodato e Entrega de Equipamentos",
    description:
      "Termo jurídico vinculado aos Ativos & Comodato do Fácila, listando automaticamente todos os equipamentos instalados (marca, modelo, número de série).",
    category: "comodato",
    sourceScope: "contract",
    pageSettingsJson: {
      ...DEFAULT_PAGE_SETTINGS,
      headerSubtitle: "Termo de Comodato de Equipamentos",
    },
    customFieldsSchema: [
      {
        key: "local_instalacao",
        label: "Local de instalação dos equipamentos",
        type: "text",
        required: false,
        placeholder: "Ex.: Matriz — Portaria Principal",
      },
      {
        key: "valor_estimado_bens",
        label: "Valor total estimado dos equipamentos (para indenização)",
        type: "currency",
        required: false,
        placeholder: "Ex.: R$ 8.500,00",
      },
    ],
    defaultSignersConfig: DEFAULT_TWO_PARTIES_SIGNERS,
    contentJson: {
      type: "doc",
      content: [
        h(1, "TERMO DE COMODATO E ENTREGA DE EQUIPAMENTOS — {{documento.codigo}}", "center"),
        p(
          "COMODANTE: {{emissor.razao_social}}, CNPJ nº {{emissor.cnpj}}, com sede em {{emissor.endereco_completo}}.",
          { align: "justify" },
        ),
        p(
          "COMODATÁRIA: {{cliente.razao_social}}, CPF/CNPJ nº {{cliente.documento}}, sediada em {{cliente.endereco_completo}}.",
          { align: "justify" },
        ),
        h(2, "1. DOS EQUIPAMENTOS CEDIDOS EM COMODATO"),
        p(
          "1.1. Em vinculação ao contrato {{contrato.nome}}, a COMODANTE cede em regime de comodato gratuito à COMODATÁRIA os equipamentos relacionados abaixo, entregues em perfeito estado de funcionamento e conservação:",
          { align: "justify" },
        ),
        p("{{tabela.ativos_comodato}}"),
        p("{{#se custom.local_instalacao}}1.2. Local de instalação: {{custom.local_instalacao}}.{{/se}}"),
        h(2, "2. DA GUARDA, USO E RESPONSABILIDADE"),
        p(
          "2.1. A COMODATÁRIA obriga-se a conservar os bens como se próprios fossem, vedada a cessão, empréstimo, remoção ou intervenção técnica por terceiros não autorizados pela COMODANTE.",
          { align: "justify" },
        ),
        p(
          "2.2. Em caso de perda, furto, dano por mau uso ou não devolução dos equipamentos ao término do contrato, a COMODATÁRIA ressarcirá o valor de reposição dos bens{{#se custom.valor_estimado_bens}}, estimado em {{custom.valor_estimado_bens}}{{/se}}.",
          { align: "justify" },
        ),
        h(2, "3. DA DEVOLUÇÃO E VALIDADE ELETRÔNICA"),
        p(
          "3.1. Encerrado o contrato principal por qualquer motivo, a COMODATÁRIA compromete-se a franquear o acesso para retirada ou restituir integralmente os equipamentos no prazo máximo de 10 (dez) dias corridos.",
          { align: "justify" },
        ),
        p(
          "3.2. As partes reconhecem a plena validade da assinatura eletrônica deste termo nos termos da MP nº 2.200-2/2001, Lei nº 14.063/2020 e art. 784, § 4º do CPC, elegendo o foro de {{foro.cidade_uf}}.",
          { align: "justify" },
        ),
        p("{{bloco.assinaturas}}"),
      ],
    },
  },
  {
    slug: "termo-aditivo-contratual",
    name: "Termo Aditivo Contratual / Reajuste",
    description:
      "Formalize reajustes de valor (IPCA/IGPM), prorrogação de prazo ou alterações de escopo mantendo o vínculo com o contrato principal.",
    category: "addendum",
    sourceScope: "contract",
    pageSettingsJson: {
      ...DEFAULT_PAGE_SETTINGS,
      headerSubtitle: "Termo Aditivo Contratual",
    },
    customFieldsSchema: [
      {
        key: "numero_aditivo",
        label: "Número do Aditivo",
        type: "text",
        required: true,
        defaultValue: "1º",
        placeholder: "Ex.: 1º, 2º",
      },
      {
        key: "alteracoes_detalhadas",
        label: "Descrição das alterações pactuadas",
        type: "textarea",
        required: true,
        placeholder: "Ex.: Reajuste do valor mensal e inclusão de novo ponto de atendimento",
      },
    ],
    defaultSignersConfig: DEFAULT_TWO_PARTIES_SIGNERS,
    contentJson: {
      type: "doc",
      content: [
        h(1, "{{custom.numero_aditivo}} TERMO ADITIVO AO CONTRATO — {{documento.codigo}}", "center"),
        p(
          "As partes {{emissor.razao_social}} (CNPJ {{emissor.cnpj}}) e {{cliente.razao_social}} (CPF/CNPJ {{cliente.documento}}), já devidamente qualificadas no contrato \"{{contrato.nome}}\", firmam o presente Termo Aditivo sob as condições abaixo:",
          { align: "justify" },
        ),
        h(2, "CLÁUSULA 1ª — DAS ALTERAÇÕES"),
        p("1.1. Alterações pactuadas: {{custom.alteracoes_detalhadas}}", { align: "justify" }),
        p(
          "1.2. Com este aditivo, o valor vigente do contrato passa a ser de {{contrato.valor}} ({{contrato.valor_extenso}}), com periodicidade {{contrato.ciclo}} e vencimento todo dia {{contrato.dia_vencimento}}.",
          { align: "justify" },
        ),
        p("{{tabela.reajustes}}"),
        h(2, "CLÁUSULA 2ª — DA RATIFICAÇÃO"),
        p(
          "2.1. Permanecem inalteradas e plenamente ratificadas todas as demais cláusulas e condições do contrato original que não conflitarem com o disposto neste Termo Aditivo.",
          { align: "justify" },
        ),
        p(
          "2.2. As partes ratificam a validade da assinatura eletrônica nos termos da MP nº 2.200-2/2001, Lei nº 14.063/2020 e art. 784, § 4º do CPC.",
          { align: "justify" },
        ),
        p("{{bloco.assinaturas}}"),
      ],
    },
  },
  {
    slug: "termo-distrato-contratual",
    name: "Termo de Distrato e Encerramento Contratual",
    description:
      "Formaliza o encerramento amigável de um contrato, listando equipamentos em comodato a devolver e condições de quitação.",
    category: "termination",
    sourceScope: "contract",
    pageSettingsJson: {
      ...DEFAULT_PAGE_SETTINGS,
      headerSubtitle: "Termo de Distrato Contratual",
    },
    customFieldsSchema: [
      {
        key: "data_encerramento",
        label: "Data efetiva do encerramento",
        type: "date",
        required: true,
      },
      {
        key: "condicoes_quitacao",
        label: "Condições financeiras / quitação",
        type: "textarea",
        required: false,
        defaultValue:
          "As faturas emitidas até a data de encerramento permanecem devidas até sua integral quitação, dando-se plena quitação recíproca após o pagamento final.",
      },
    ],
    defaultSignersConfig: DEFAULT_TWO_PARTIES_SIGNERS,
    contentJson: {
      type: "doc",
      content: [
        h(1, "TERMO DE DISTRATO CONTRATUAL — {{documento.codigo}}", "center"),
        p(
          "Pelo presente Termo de Distrato, {{emissor.razao_social}} (CNPJ {{emissor.cnpj}}) e {{cliente.razao_social}} (CPF/CNPJ {{cliente.documento}}) resolvem, de comum acordo, encerrar o contrato \"{{contrato.nome}}\", mediante as seguintes condições:",
          { align: "justify" },
        ),
        h(2, "1. DO ENCERRAMENTO"),
        p(
          "1.1. Fica rescindido de pleno direito o contrato supra mencionado a partir de {{custom.data_encerramento}}, cessando a prestação dos serviços contratados nesta data.",
          { align: "justify" },
        ),
        h(2, "2. DA QUITAÇÃO E OBRIGAÇÕES PENDENTES"),
        p("2.1. {{custom.condicoes_quitacao}}", { align: "justify" }),
        h(2, "3. DA DEVOLUÇÃO DE EQUIPAMENTOS"),
        p(
          "{{#se possui_ativos}}3.1. Os equipamentos abaixo, cedidos em comodato ou locação, deverão ser devolvidos ou disponibilizados para retirada em até 10 (dez) dias:{{/se}}",
          { align: "justify" },
        ),
        p("{{tabela.ativos_comodato}}"),
        p(
          "As partes firmam eletronicamente este distrato com plena validade jurídica (MP nº 2.200-2/2001, Lei nº 14.063/2020 e art. 784, § 4º do CPC), elegendo o foro de {{foro.cidade_uf}}.",
          { align: "justify" },
        ),
        p("{{bloco.assinaturas}}"),
      ],
    },
  },
  {
    slug: "acordo-confidencialidade-nda",
    name: "Acordo de Confidencialidade e Sigilo (NDA)",
    description:
      "Acordo mútuo de sigilo para negociações comerciais, projetos técnicos ou compartilhamento de dados sensíveis.",
    category: "nda",
    sourceScope: "client",
    pageSettingsJson: {
      ...DEFAULT_PAGE_SETTINGS,
      headerSubtitle: "Acordo de Confidencialidade (NDA)",
    },
    customFieldsSchema: [
      {
        key: "finalidade_projeto",
        label: "Finalidade / Projeto em negociação",
        type: "text",
        required: true,
        placeholder: "Ex.: Avaliação técnica e proposta comercial de automação",
      },
      {
        key: "prazo_sigilo_anos",
        label: "Prazo de confidencialidade (anos)",
        type: "text",
        required: false,
        defaultValue: "5 (cinco) anos",
      },
    ],
    defaultSignersConfig: DEFAULT_TWO_PARTIES_SIGNERS,
    contentJson: {
      type: "doc",
      content: [
        h(1, "ACORDO DE CONFIDENCIALIDADE E SIGILO (NDA) — {{documento.codigo}}", "center"),
        p(
          "Pelo presente instrumento, {{emissor.razao_social}} (CNPJ {{emissor.cnpj}}) e {{cliente.razao_social}} (CPF/CNPJ {{cliente.documento}}) firmam o presente Acordo de Confidencialidade com a finalidade de: {{custom.finalidade_projeto}}.",
          { align: "justify" },
        ),
        h(2, "1. INFORMAÇÕES CONFIDENCIAIS"),
        p(
          "1.1. Consideram-se confidenciais todas as informações técnicas, comerciais, financeiras, operacionais, softwares, plantas, senhas e bases de dados compartilhadas entre as partes, em qualquer suporte físico ou digital.",
          { align: "justify" },
        ),
        h(2, "2. OBRIGAÇÕES E PRAZO"),
        p(
          "2.1. As partes comprometem-se a utilizar as Informações Confidenciais exclusivamente para a finalidade acordada, mantendo sigilo absoluto pelo prazo de {{custom.prazo_sigilo_anos}} contados da data de assinatura.",
          { align: "justify" },
        ),
        h(2, "3. ASSINATURA ELETRÔNICA E FORO"),
        p(
          "3.1. Este acordo é assinado eletronicamente com plena validade jurídica (MP nº 2.200-2/2001 e Lei nº 14.063/2020), elegendo-se o foro de {{foro.cidade_uf}}.",
          { align: "justify" },
        ),
        p("{{bloco.assinaturas}}"),
      ],
    },
  },
];
