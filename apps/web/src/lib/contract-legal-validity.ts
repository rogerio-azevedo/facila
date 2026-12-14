export type LegalPillarItem = {
  code: string;
  law: string;
  title: string;
  summary: string;
  howFacilaComplies: string;
};

export type TechnicalSafeguardItem = {
  title: string;
  badge: string;
  description: string;
};

export type AuditStepItem = {
  step: string;
  title: string;
  description: string;
};

export type LegalFaqItem = {
  question: string;
  answer: string;
};

export const LEGAL_VALIDITY_DOCUMENT_META = {
  title: "Declaração Técnica e Base Legal da Assinatura Eletrônica",
  subtitle: "Conformidade jurídica e mecanismos criptográficos de integridade — Fácila ERP",
  version: "Versão 1.0",
  classification: "Documento Informativo Público para Clientes, Signatários e Departamentos Jurídicos",
  intro:
    "O Fácila ERP disponibiliza um motor nativo de Assinatura Eletrônica Avançada projetado conforme a legislação brasileira vigente para contratos privados, aditivos, termos de entrega, comodatos e propostas comerciais. Este documento explica, de forma objetiva e verificável, o fundamento legal, as garantias criptográficas aplicadas a cada documento e como qualquer terceiro — cliente, advogado ou juízo — pode auditar a autenticidade de um PDF assinado.",
} as const;

export const LEGAL_PILLARS: LegalPillarItem[] = [
  {
    code: "01",
    law: "MP nº 2.200-2/2001 — Art. 10, § 2º",
    title: "Equivalência jurídica de meios eletrônicos aceitos pelas partes",
    summary:
      "A Medida Provisória que instituiu a ICP-Brasil reconhece expressamente a validade de documentos eletrônicos assinados por outros meios de comprovação de autoria e integridade, desde que admitidos pelas partes como válidos — o mesmo fundamento legal adotado pelos principais provedores de assinatura eletrônica do mercado brasileiro.",
    howFacilaComplies:
      "No ato da assinatura, cada signatário manifesta ciência e concordância expressa com o documento e com o meio eletrônico utilizado, sendo o aceite registrado na trilha de auditoria e no Certificado de Assinaturas anexado ao PDF final.",
  },
  {
    code: "02",
    law: "Lei nº 14.063/2020 — Art. 4º, II",
    title: "Enquadramento como Assinatura Eletrônica Avançada",
    summary:
      "A Lei nº 14.063/2020 classifica as assinaturas eletrônicas em Simples, Avançada e Qualificada. A Assinatura Eletrônica Avançada exige associação unívoca ao signatário, uso de dados sob seu controle exclusivo e detecção imediata de qualquer modificação posterior no documento.",
    howFacilaComplies:
      "O Fácila ERP vincula a assinatura ao signatário mediante código único descartável (OTP) enviado ao seu e-mail, confirmação de nome completo e CPF, registro técnico de IP/dispositivo/data-hora UTC, KYC opcional (selfie + RG/CNH criptografados) e proteção de integridade por hash SHA-256 + trilha encadeada (Hash Chain).",
  },
  {
    code: "03",
    law: "Lei nº 14.620/2023 — Art. 784, § 4º do CPC",
    title: "Força de Título Executivo Extrajudicial sem duas testemunhas",
    summary:
      "A alteração no Código de Processo Civil estabeleceu expressamente que, nos títulos executivos constituídos ou atestados por meio eletrônico, é admitida qualquer modalidade de assinatura eletrônica prevista em lei, dispensada a assinatura de testemunhas quando sua integridade for conferida por provedor de assinatura.",
    howFacilaComplies:
      "O Fácila ERP atua como plataforma de emissão, custódia da trilha de auditoria e verificação independente de integridade — podendo ainda aplicar Selo Criptográfico PAdES com Certificado Digital A1 ICP-Brasil (da empresa emissora ou da própria plataforma Fácila) e Carimbo do Tempo RFC 3161.",
  },
  {
    code: "04",
    law: "Lei nº 13.709/2018 — LGPD",
    title: "Privacidade, minimização e proteção de evidências",
    summary:
      "A comprovação de autoria não deve expor indevidamente dados pessoais sensíveis de signatários em consultas públicas.",
    howFacilaComplies:
      "Na consulta pública de autenticidade, CPF e e-mail dos signatários são mascarados; arquivos de selfie e documento oficial (quando exigidos) são armazenados criptografados com AES-256-GCM e acessíveis apenas para auditoria por administradores autorizados.",
  },
];

export const TECHNICAL_SAFEGUARDS: TechnicalSafeguardItem[] = [
  {
    title: "Congelamento Imutável com Hash SHA-256",
    badge: "Integridade Criptográfica",
    description:
      "Antes do envio aos signatários, o PDF original é congelado e tem sua impressão digital criptográfica SHA-256 (256 bits) calculada e gravada. Ao concluir todas as assinaturas, um novo SHA-256 é calculado para o PDF consolidado final. Alterar um único caractere ou pixel muda completamente o hash e acusa adulteração.",
  },
  {
    title: "Autenticação Multifator do Signatário (OTP + Evidências)",
    badge: "Comprovação de Autoria",
    description:
      "Cada signatário recebe link exclusivo com token aleatório de alta entropia e valida a posse do seu e-mail por código OTP de 6 dígitos (armazenado como hash com prazo de validade e limite de tentativas). O sistema coleta nome, CPF, IP de origem, navegador/dispositivo (User-Agent), timestamp UTC e geolocalização opcional.",
  },
  {
    title: "Verificação Reforçada de Identidade (KYC Opcional)",
    badge: "Selfie + RG/CNH",
    description:
      "Para contratos de maior valor ou risco, a empresa emissora pode exigir captura de selfie e foto do documento oficial (RG ou CNH) no momento da assinatura. As imagens são criptografadas com AES-256-GCM antes da gravação em nuvem.",
  },
  {
    title: "Trilha de Auditoria Encadeada (Hash Chain)",
    badge: "Prova Append-Only",
    description:
      "Todos os eventos do ciclo de vida do contrato (criação, congelamento, envios, aberturas, validação de OTP, assinatura, selagem e lembretes) são registrados de forma exclusivamente cumulativa. Cada registro inclui o hash SHA-256 do registro anterior, formando uma corrente verificável contra edição retroativa.",
  },
  {
    title: "Folha de Certificado de Assinaturas + QR Code",
    badge: "Verificação Pública",
    description:
      "Ao finalizar todas as assinaturas, o Fácila ERP anexa automaticamente ao PDF uma folha de Certificado de Assinaturas contendo todas as partes, datas/horas, hashes SHA-256, código verificador único (FCL-XXXX-XXXX-XXXX) e QR Code apontando para o validador público.",
  },
  {
    title: "Selo Criptográfico PAdES (ICP-Brasil A1) & Carimbo RFC 3161",
    badge: "Verificável no ITI / Adobe",
    description:
      "Quando habilitado com certificado digital A1 ICP-Brasil (do emissor ou institucional da Plataforma Fácila), o PDF final recebe assinatura criptográfica PAdES (ETSI.CAdES.detached), reconhecida nativamente no Adobe Acrobat Reader e no Validador Oficial do ITI (validar.iti.gov.br). Opcionalmente, também suporta Carimbo do Tempo oficial RFC 3161 por ACT com download do token binário .tsr.",
  },
];

export const INDEPENDENT_AUDIT_STEPS: AuditStepItem[] = [
  {
    step: "1",
    title: "Acesse o Validador Público ou escaneie o QR Code",
    description:
      "Abra a página pública de verificação (/verificar) ou aponte a câmera do celular para o QR Code impresso na folha de Certificado de Assinaturas do PDF recebido.",
  },
  {
    step: "2",
    title: "Confira o status, a corrente de auditoria e os signatários",
    description:
      "O portal exibe o status oficial do envelope, a integridade da trilha encadeada SHA-256, o emissor e a lista de signatários (com dados pessoais mascarados conforme a LGPD).",
  },
  {
    step: "3",
    title: "Valide o arquivo PDF localmente no navegador (100% privado)",
    description:
      "Selecione o arquivo PDF recebido no validador: o próprio navegador calcula o SHA-256 localmente (sem enviar o arquivo a nenhum servidor) e confirma se o arquivo bate byte a byte com o documento oficial registrado. Quando selado em PAdES ICP-Brasil, também pode ser conferido diretamente no Adobe Acrobat Reader e em validar.iti.gov.br.",
  },
];

export const LEGAL_FAQ: LegalFaqItem[] = [
  {
    question: "Preciso ter certificado digital (e-CPF / token) para assinar pelo Fácila?",
    answer:
      "Não. A assinatura eletrônica avançada foi criada justamente para oferecer segurança jurídica sem fricção: o signatário assina pelo navegador do celular ou computador após validar sua identidade por e-mail (OTP), CPF e evidências técnicas registradas na auditoria.",
  },
  {
    question: "Um contrato assinado assim pode ser cobrado na Justiça sem duas testemunhas?",
    answer:
      "Sim, para contratos particulares em geral. A Lei nº 14.620/2023 incluiu o § 4º no art. 784 do Código de Processo Civil (CPC), dispensando expressamente a assinatura de testemunhas em títulos executivos eletrônicos quando a integridade do documento for conferida por provedor de assinatura.",
  },
  {
    question: "E se alguém tentar editar o PDF depois de assinado?",
    answer:
      "Qualquer alteração — por menor que seja — altera o hash criptográfico SHA-256 do arquivo e, quando selado em PAdES ICP-Brasil, invalida imediatamente a assinatura digital no Adobe Acrobat Reader e no Validador do ITI. No portal público do Fácila, o arquivo adulterado será sinalizado como DIVERGENTE.",
  },
  {
    question: "Existe algum tipo de documento que não deve usar assinatura eletrônica avançada?",
    answer:
      "Sim. Atos solenes que a lei exige expressamente por escritura pública em cartório (como compra e venda de imóveis acima de 30 salários mínimos) ou documentos submetidos a órgãos públicos/cartórios que exijam especificamente assinatura qualificada ICP-Brasil individual de cada signatário devem seguir o rito próprio exigido por lei.",
  },
];

export const LEGAL_TRANSPARENCY_NOTE =
  "Nota de transparência jurídica: Este documento descreve a arquitetura técnica e o enquadramento legal geral da assinatura eletrônica no Brasil (MP nº 2.200-2/2001, Lei nº 14.063/2020, Lei nº 14.620/2023 e LGPD). Ele possui caráter informativo e técnico-institucional e não substitui parecer jurídico individualizado para operações que exijam forma pública ou solenidade específica prevista em lei.";
