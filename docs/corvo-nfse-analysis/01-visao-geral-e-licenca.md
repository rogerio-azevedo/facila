# 01 — Visão Geral do `corvo-nfse` e Análise Jurídica da Licença (`AGPL-3.0-only`)

> **Repositório analisado:** [`https://github.com/corvo-technology/corvo-nfse`](https://github.com/corvo-technology/corvo-nfse) (branch `main`, snapshot completo inspecionado em 2026-12-04).

---

## 1. O que é o `corvo-nfse`

O **Corvo** é uma plataforma open-source de **infraestrutura fiscal brasileira como API (API-first + MCP-first)** voltada primariamente a empresas do **MEI e Simples Nacional**, composta por:

- **Núcleo em produção:** emissão, cálculo prévio, agendamento, recorrência, importação em lote, cancelamento, substituição e sincronização de **NFS-e no Padrão Nacional** (Sefin/ADN).
- **Expansão em homologação (recém-construída):** motor próprio de **NF-e (modelo 55 — mercadorias)** e **NFC-e (modelo 65 — varejo/consumidor)** em TypeScript puro falando diretamente com os Web Services SOAP 1.2 das SEFAZ estaduais, SVAN, SVRS e contingência SVC-AN/SVC-RS — sem depender de gateways fiscais pagos (Focus NFe, Nuvem Fiscal, TecnoSpeed, etc.).
- **Ecossistema de distribuição:** painel web em Next.js bilíngue (`pt`/`en`), servidor **MCP remoto via OAuth** para agentes de IA (Claude Code, Cursor, Codex), `llms.txt` / `llms-full.txt`, **9 SDKs oficiais** (Node, Python, Go, PHP, Ruby, Rust, Java, Elixir, .NET), CLI (`corvo`) e **6 conectores de vendas/pagamentos** (Stripe, AbacatePay, Woovi, PushinPay, Hotmart e Kiwify).
- **Modos de operação:** `DEPLOYMENT_MODE=cloud` (SaaS com planos, franquia mensal e ledger de créditos via Stripe/Woovi) e `DEPLOYMENT_MODE=self_hosted` (sem cobrança, sem créditos, pronto para Docker Compose / Caddy / Dokploy).

---

## 2. Raio-X Quantitativo e Escala do Repositório

Uma leitura direta do repositório clonado mostra que **não se trata de um protótipo**, mas de um sistema de engenharia muito maduro e rigorosamente testado:

| Métrica | Valor Real Medido |
|---|---|
| Total de arquivos (sem `.git`) | **2.679 arquivos** |
| Módulos de domínio na API (`api/src/modules/`) | **28 módulos** |
| Migrations TypeORM (`api/src/infra/database/migrations/`) | **110 migrations** |
| Arquivos de teste na API (`*.spec.ts`) | **679 arquivos** |
| Arquivos de teste no Frontend (`web/tests/`) | **185 arquivos** |
| Operações no contrato OpenAPI (`docs/openapi/openapi.json`) | **113 operações** (versão `0.4.0`, 590 KB) |
| Schemas XSD oficiais da NF-e vendorizados | **25 XSDs** (`PL_010h_v1.03`, 13/11/2026) |
| Certificados na cadeia ICP-Brasil vendorizada | **186 certificados** (ITI oficial) |
| Documentação técnica e runbooks (`docs/`) | Arquitetura, limitações fiscais, NT 009, spike NF-e, fixtures RTC, 8+ runbooks operacionais |

---

## 3. Stack Tecnológica Completa

```mermaid
flowchart TB
  subgraph Clientes["Consumidores"]
    WEB["Painel Web<br/>Next.js 16.4 · React 19.3 · Tailwind 4<br/>next-intl · PostHog · Playwright"]
    SDKS["9 SDKs Oficiais + CLI + REST<br/>X-API-Key (corvo_test_ / corvo_live_)"]
    AI["Agentes de IA<br/>MCP over HTTP + OAuth 2.0 + llms.txt"]
    EXT["Plataformas de Venda<br/>Stripe · AbacatePay · Woovi<br/>PushinPay · Hotmart · Kiwify"]
  end

  subgraph Backend["Backend Monolito Modular (NestJS 11 · Node 24 · TS Strict)"]
    API["Processo API (HTTP :3000)<br/>Express · Helmet · Throttler<br/>class-validator · Zod 4 · Swagger"]
    WORKER["Processo Worker (:3002)<br/>OutboxRelay · BullMQ Processors<br/>Cron Schedulers · Portal Monitor"]
  end

  subgraph Infra["Infraestrutura & Dados"]
    PG[("PostgreSQL 17<br/>TypeORM · RLS por tenant<br/>PgBouncer-safe · Role runtime restrita")]
    REDIS[("Redis 7<br/>BullMQ · Locks distribuídos<br/>Rate limit gov · Circuit breakers")]
    S3[("S3 / R2 / LocalStack<br/>XMLs · DANFSe · DANFE · DANFCE")]
    RTC["Calculadora RTC Oficial<br/>Java 25 + SQLite offline (:8080)<br/>ReceitaFederal (MIT)"]
    PROXY["gov-proxy (Opcional)<br/>HTTP CONNECT mTLS passthrough"]
  end

  subgraph Gov["Autoridades Fiscais"]
    SEFIN["Sefin / ADN Nacional<br/>NFS-e via open-nfse"]
    SEFAZ["12 Autoridades SEFAZ<br/>+ SVC-AN / SVC-RS<br/>SOAP 1.2 + mTLS HTTP/1.1"]
  end

  WEB --> API
  SDKS --> API
  AI --> API
  EXT --> API
  API --> PG
  API --> REDIS
  WORKER --> PG
  WORKER --> REDIS
  WORKER --> S3
  WORKER --> RTC
  WORKER --> SEFIN
  WORKER --> SEFAZ
  WORKER -.->|"failover de rede"| PROXY
  PROXY -.-> SEFIN
  PROXY -.-> SEFAZ
```

### Principais Dependências Técnicas Relevantes (`api/package.json`)

| Categoria | Bibliotecas no `corvo-nfse` | Licença da Lib | Já existe no Facila? |
|---|---|---|---|
| **NFS-e Nacional** | `open-nfse` (fork `corvo-technology/open-nfse`) | MIT | **Sim** (`open-nfse@0.12.0-rc.2` oficial — mais novo em NT 009!) |
| **Assinatura XMLDSig** | `xml-crypto@^6.4.0` | MIT | Não (usa apenas internamente via `open-nfse`) |
| **Validação XSD** | `xmllint-wasm@^5.2.0` | MIT | Transitive (já em `serverExternalPackages` no `next.config.ts`!) |
| **Parse/Build XML** | `fast-xml-parser@^5.6.0`, `fast-xml-builder@^1.3.2` | MIT | Transitive |
| **Criptografia / PKCS#12** | `node-forge@^1.4.0`, `node:crypto` | BSD-3 / Node | Transitive via `open-nfse` |
| **HTTP / mTLS** | `undici@^8.1.0` | MIT | Nativo no Node / transitive |
| **Precisão Monetária** | `decimal.js@^10.6.0` | MIT | **Não** (Facila usa `number` / `Math.round`) |
| **Geração PDF / QR Code** | `pdfkit@^0.20.2`, `fontkit@^2.0.4`, `qrcode@^1.5.4` | MIT | **Sim** (`pdfkit@^0.20.2`, `qrcode@^1.5.4`) |
| **Planilhas / ZIP** | `csv-parse`, `exceljs`, `archiver` | MIT | `jszip` (sem `csv-parse`/`exceljs`) |
| **Filas / Cache** | `bullmq@^5.78.0`, `ioredis@^5.11.0` | MIT | **Não** |
| **Observabilidade** | `@opentelemetry/*`, `@sentry/nestjs`, `pino`, `nestjs-pino` | Apache-2 / MIT | **Não** |
| **Calculadora Reforma Trib.** | `ReceitaFederal/calculadora-rtc-regime-regular` (Docker) | **MIT** | **Não** |

> **Observação crucial:** **100% das bibliotecas de baixo nível** usadas pelo Corvo para construir o motor NF-e/NFC-e e a Calculadora RTC são **MIT ou BSD**! Apenas o código de aplicação do próprio `corvo-nfse` é `AGPL-3.0-only`.

---

## 4. Inventário Completo dos 28 Módulos do `corvo-nfse`

| Grupo | Módulos em `api/src/modules/` | Responsabilidade |
|---|---|---|
| **Núcleo Fiscal Multi-Documento** | `fiscal-core`, `invoice`, `nfe`, `nfce` | Roteamento unificado `/v1/invoices` por `type` (`nfse`/`nfe`/`nfce`), pipeline fiscal, XML builders, eventos, inutilização, contingência SVC/offline, reconciliação e pacote do contador. |
| **Cadastros & Certificados** | `company`, `certificate`, `service-favorites` | Empresas emissoras, perfis fiscais/tributários versionados, configurações NF-e (`IE`, `CRT`, série, `pCredSN`), checagem SEFAZ `ConsCad`, certificados A1 com envelope encryption + alertas de vencimento, favoritos de serviços e produtos. |
| **Monitoramento & Sincronia Gov** | `portal-reachability`, `portal-sync`, `mei-limit`, `manual-review-warnings` | Sondas de conectividade com Sefin/ADN/SEFAZ + failover de proxy, sincronia incremental ADN via NSU (`fetchByNsu`), controle de teto anual do MEI (R\$ 81k) e varredura/alertas de notas em revisão manual. |
| **Automação & Integrações** | `invoice-schedule`, `import`, `integrations`, `webhooks-config` | Agendamento único/recorrente (semanal/quinzenal/mensal), importação CSV/Excel em lote, conectores de pagamento (Stripe, AbacatePay, Woovi, PushinPay, Hotmart, Kiwify) e webhooks de saída assinados com HMAC + retry. |
| **Entrega & Agentes** | `email`, `lifecycle-emails`, `download-links`, `mcp` | E-mails transacionais sem anexo com links permanentes `/d/<token>/pdf|xml` revogáveis, e-mails de ciclo de vida/resumo semanal e servidor MCP remoto via OAuth com 30+ ferramentas e confirmação explícita para ações destrutivas. |
| **SaaS, Segurança & Plataforma** | `auth`, `security`, `billing`, `credits`, `credits-alerts`, `plans`, `account-audit`, `platform-admin`, `health`, `public-config` | OTP por e-mail + Google/GitHub OAuth, API Keys (`corvo_test_`/`corvo_live_`), Turnstile, billing Stripe/Woovi, franquia + ledger imutável de créditos, trilha de auditoria e painel super-admin. |

---

## 5. Análise Jurídica e Estratégica da Licença `AGPL-3.0-only`

Este é o **ponto de atenção nº 1** antes de tomar qualquer decisão técnica sobre o `corvo-nfse`.

### 5.1 O que a `AGPL-3.0-only` impõe

O arquivo `LICENSE` e os `package.json` do repositório declaram explicitamente **`AGPL-3.0-only`** (GNU Affero General Public License v3.0, sem cláusula "or later").

Diferente da GPL comum (que só dispara copyleft na *distribuição* de binários), a **Seção 13 da AGPL-3.0** inclui a cláusula de **interação remota em rede**:

> Se você **modificar** o programa (ou **incorporar código dele** dentro do Facila) e disponibilizar o sistema modificado a usuários através de uma rede (SaaS web, API, ERP), você é **legalmente obrigado** a oferecer o **código-fonte correspondente de toda a obra derivada** sob licença `AGPL-3.0` a todos os usuários que interagirem com ele pela rede.

### 5.2 O que é PROIBIDO vs PERMITIDO para o Facila (SaaS Proprietário)

| Ação | Permitido mantendo o Facila proprietário? | Explicação |
|---|---|---|
| Copiar arquivos/funções do `corvo-nfse` (ex.: `danfe-renderer.ts`, `nfe-gateway.ts`, `xml-signer.ts`) para dentro do repo do Facila | **NÃO (PROIBIDO)** | Cria obra derivada sob AGPL-3.0. Obrigaria abrir o código do Facila (ou violaria direitos autorais). |
| Traduzir linha a linha código do `corvo-nfse` mudando apenas nomes de variáveis | **NÃO (PROIBIDO)** | Ainda caracteriza obra derivada/plágio de código protegido por copyright. |
| Rodar o `corvo-nfse` **sem modificações** em container separado (`self_hosted`) e chamá-lo via HTTP REST API a partir do Facila | **SIM (PERMITIDO)** | Comunicação por rede via API pública/REST entre dois programas independentes é amplamente aceita como *aggregate* (e não obra derivada), desde que o Corvo não seja modificado (e se modificar o Corvo, basta publicar apenas o fork do Corvo sob AGPL-3.0, mantendo o Facila separado). *Validar com jurídico se desejar certeza formal.* |
| Estudar os **conceitos arquiteturais**, padrões de engenharia (Outbox, RLS, Envelope Encryption, reconciliação, state machines) e **implementar do zero (clean-room)** no Facila usando especificações públicas (MOC SEFAZ, XSDs oficiais, LC 214, NT 009) e libs **MIT/BSD** | **SIM (PERMITIDO)** | Ideias, arquitetura, padrões de software, protocolos governamentais (SOAP 1.2 SEFAZ, leiaute NF-e 4.00, XSDs da Fazenda, regras tributárias) **não** são protegidos por copyright. |
| Usar a **Calculadora RTC oficial da Receita Federal** (`ReceitaFederal/calculadora-rtc-regime-regular`) ou `open-nfse` oficial | **SIM (PERMITIDO)** | Ambos possuem licença **MIT** (permissiva para uso comercial fechado). |
| Contratar licença comercial junto à Corvo Technology (caso ofereçam dual-licensing) | **SIM (mediante contrato)** | Somente se os detentores do copyright oferecerem licenciamento comercial separado. |

---

## 6. Matriz Decisória Estratégica: Como Aproveitar o `corvo-nfse` no Facila?

Avaliando as **4 estratégias possíveis** para o Facila evoluir sua emissão fiscal e ganhar **NF-e de venda de equipamentos**:

| Critério | Opção A: Self-host Corvo (API Sidecar) | Opção B: Motor NF-e Nativo Clean-Room no Facila | Opção C: Híbrida (Gateway Pago p/ NF-e no curto prazo + Nativo depois) | Opção D: Só Referência + Motor Nativo Modular (Recomendada) |
|---|---|---|---|---|
| **Risco Jurídico (AGPL-3.0)** | Baixo se 100% isolado e sem modificações (médio se precisar customizar regras) | **Zero** (100% código próprio + libs MIT + XSDs oficiais) | **Zero** | **Zero** |
| **Cobertura de Lucro Presumido / Real (CRT 3)** | **NÃO ATENDE** (Corvo só faz Simples/MEI `CRT 1/4`) | **TOTAL** (desenhado para MEI, Simples, Presumido e Real) | **TOTAL** (Focus NFe / Nuvem Fiscal / TecnoSpeed já cobrem tudo) | **TOTAL** (Fase 1 Simples/MEI + Fase 2 Presumido/Real/DIFAL) |
| **Venda de Equipamentos (Frete, Transportadora, Duplicatas, Serial/IMEI, Devolução/Comodato)** | **NÃO ATENDE** (`modFrete=9` fixo, sem `cobr`, sem `finNFe=4`, sem `infAdProd` serial) | **TOTAL** (integrado direto a Pedidos, Contas a Receber e Inter) | **TOTAL** (via JSON da API do gateway) | **TOTAL** |
| **Homologação SEFAZ Real Hoje** | **Pendente** no próprio Corvo (`nfe-spike.md`) | Exige homologação com certificado A1 + IE real (1–2 semanas) | **Pronta no dia 1** (já homologado em todas as 27 UFs) | Exige homologação própria (com runbook estruturado) |
| **Custo Recorrente de Infra / Por Nota** | VPS Docker (~R\$ 150–300/mês) + Redis + Postgres separado (duplicação de dados!) | **Zero por nota** (roda na infra do Facila + worker opcional) | R\$ 0,10–0,50/nota ou mensalidade por CNPJ emissor (escala cara multi-tenant) | **Zero por nota** + controle total de margem SaaS |
| **Duplicação de Dados (Empresas, Certificados, Clientes)** | **Alta** (precisa sincronizar `issuers`, certificados A1 e clientes entre Facila e Corvo) | **Zero** (usa `issuers`, `clients`, `addresses`, `accounts_receivable`, R2 já existentes!) | Média (envia payload ou cadastra CNPJ/cert no gateway) | **Zero** (fonte única da verdade no Facila) |
| **Time-to-Market NF-e Equipamentos** | Inviável para Presumido/Real/Frete sem forkar o Corvo | 5–8 semanas para MVP completo + homologação | **1–2 semanas** para primeira NF-e em produção | 1–2 semanas (se usar adapter plugável) ou 5–8 semanas 100% nativo |

### Recomendação Estratégica Clara

1. **NÃO adote o `corvo-nfse` como substituto do motor NFS-e do Facila.** Como veremos no [Documento 05](./05-comparativo-corvo-vs-facila.md), em vários aspectos da NFS-e (NT 009 com `cCredPres`/`diferimento`/`tpEnteGov`, `regApTribSN` configurável, Lucro Presumido/Real com retenções federais, integração nativa com Contratos/Contas a Receber/Banco Inter), o Facila **já está mais completo** para seu público-alvo! O ganho aqui é **absorver as lições de engenharia** (reconciliação, fila, segurança de certificado, RLS, observabilidade).
2. **Para NF-e de Venda de Equipamentos, projete a interface `ProductInvoiceGateway` (Ports & Adapters)** no Facila:
   - **Caminho 100% Soberano (Recomendado se prazo de 5–8 semanas for confortável):** implementar o **Motor NF-e 4.00 Nativo (clean-room)** em TypeScript puro (libs MIT: `xml-crypto`, `xmllint-wasm`, `fast-xml-builder`, `pdfkit`, `undici` HTTP/1.1 + XSDs `PL_010h_v1.03` + tabela IBPT), dando **custo marginal zero por nota**, integração nativa com `accounts_receivable` / Banco Inter / DANFE branded Facila e suporte total a Simples + Presumido/Real + Transporte + Devolução/Comodato!
   - **Atalho de Go-to-Market (se houver urgência comercial imediata de emitir NF-e em 1–2 semanas):** plugar inicialmente um adapter de gateway fiscal (ex.: Nuvem Fiscal ou Focus NFe) atrás da mesma porta `ProductInvoiceGateway` enquanto o motor nativo é finalizado e homologado nas SEFAZs, trocando o adapter sem mudar 1 linha do ERP (Catálogo de Equipamentos, Pedidos, Financeiro, Portal 2ª Via e Pacote do Contador)!
