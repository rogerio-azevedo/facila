# 05 — Comparativo Completo: `corvo-nfse` vs `Facila ERP` (+ Auditoria Real de Bugs & Lacunas do Facila)

Este documento coloca lado a lado **o que o `corvo-nfse` faz** e **o que o `Facila ERP` faz hoje** (com base na auditoria completa dos dois repositórios), destacando:
1. Onde o **Facila já supera o Corvo**;
2. Onde o **Corvo supera o Facila**;
3. **Bugs críticos, vulnerabilidades de segurança e dívidas técnicas reais descobertas no código atual do Facila** durante esta comparação.

---

## 1. Posicionamento Estratégico: Produtos Complementares

| Dimensão | `corvo-nfse` | `Facila ERP` |
|---|---|---|
| **Essência do Produto** | **Infraestrutura Fiscal / API-first** (emissão de documentos fiscais para desenvolvedores, SaaS, ERPs e agentes de IA) | **ERP Completo de Gestão Comercial, Financeira e Fiscal** (CRM, Contratos, Faturamento em Lote, Contas a Receber/Pagar, Banco Inter, Conciliação, DRE, Fluxo de Caixa e NFS-e) |
| **Público Fiscal Alvo** | Foco primário em **MEI e Simples Nacional** | **MEI, Simples Nacional, Lucro Presumido e Lucro Real** (padrão do schema: `lucro_presumido`) |
| **Arquitetura de Runtime** | Monolito modular NestJS (API + Worker separado) + Next.js Web + Postgres 17 + Redis 7 + S3 + RTC Java (Docker) | Full-stack Next.js 16 (App Router + Server Actions) + Drizzle + Neon Postgres + Cloudflare R2 + Vercel Crons |
| **Licença** | `AGPL-3.0-only` | Proprietário |

---

## 2. Matriz Comparativa Lado a Lado (38 Dimensões)

| # | Dimensão | `corvo-nfse` | `Facila ERP` (Atual) | Vantagem / Observação |
|---|---|---|---|---|
| 1 | **Banco de Dados & Migrations** | PostgreSQL 17 + TypeORM (110 migrations) | PostgreSQL Neon + Drizzle (15 migrations, 32 tabelas) | Empate (Drizzle é mais leve e tipado; Corvo tem teste `entity-drift`) |
| 2 | **Multi-Tenancy (Isolamento)** | **PostgreSQL RLS** (`set_config(..., true)` PgBouncer-safe) + role runtime sem `BYPASSRLS` | Isolamento somente na camada DAL (`where companyId`) + FKs compostas em tabelas novas | **Corvo** (defesa em profundidade no banco) |
| 3 | **RBAC / Permissões** | Permissões granulares (`nfse.invoices.issue`, `nfe.documents.manage`, etc.) | Policy `can(ctx, action)` — mas `member` tem quase acesso total (inclusive certificados!) | **Corvo** (Facila precisa corrigir urgentemente!) |
| 4 | **Processamento Assíncrono** | Outbox transacional + BullMQ/Redis + Worker dedicado + filas separadas `live`/`test` | **Síncrono** em Server Actions + 2 Vercel Crons seriais (cap 60s) | **Corvo** (grande salto de escala/resiliência) |
| 5 | **Motor NFS-e (`open-nfse`)** | Fork próprio `corvo-technology/open-nfse` (NT 009 r1 parcial) | **`open-nfse@0.12.0-rc.2` oficial** (NT 009 nativo + fix `tpAmb` no cancelamento!) | **Facila** na versão da lib; **Corvo** no wrapper de resiliência |
| 6 | **NFS-e: Regimes Tributários** | MEI e Simples (`regApTribSN` fixo em `1`), Regular básico | MEI, Simples (`regApTribSn` `1/2/3`), **Lucro Presumido e Real** (IRRF, CSRF 4,65% NT 007, INSS, PIS/COFINS próprio + overrides por contrato) | **Facila** (muito superior para empresas de serviço PJ!) |
| 7 | **NFS-e: NT 009 / IBS-CBS** | Declaração básica (`CST`, `cClassTrib`, `cIndOp`); sem `gDif`, `cCredPres`, `tpEnteGov`, `tpOper`, `indFinal` | **Completo no XML:** `CST`, `cClassTrib`, `cCredPres`, `diferimento` (`pDifUF/Mun/CBS`), `tributacaoRegular`, `tpEnteGov`, `tpOper`, `indFinal` + catálogo 145 `cClassTrib` e 23 `cCredPres`! | **Facila** no leiaute declaratório; **Corvo** tem a Calculadora RTC oficial |
| 8 | **Calculadora RTC (IBS/CBS)** | Integrada em Docker (`ReceitaFederal/calculadora-rtc-regime-regular` MIT, 1.7.2/V0073) + reconciliação pós-autorização | **Ausente** (lê apenas o retorno calculado pela Sefin no XML autorizado) | **Corvo** |
| 9 | **NFS-e: Provedores Municipais** | Somente Padrão Nacional (Sefin) | Padrão Nacional + consulta cadastral **ISSNet SOAP (Cuiabá)** + base SOAP mTLS | **Facila** |
| 10 | **NFS-e: Reconciliação pós-Timeout** | Write-ahead sign + `fetchDpsStatus` antes de reenviar + `reconciliation_required` + `manual_review_sweep` | **Ausente** (marca `rejected` pós-timeout → risco real de duplicidade!) | **Corvo** (gap crítico no Facila) |
| 11 | **NFS-e: Substituição (105102)** | Implementada | **Ausente** (embora `open-nfse` suporte `client.substituir()`) | **Corvo** |
| 12 | **NFS-e: Cancelamento (101101)** | Assíncrono com motivo selecionável (`issue_error`, `service_not_provided`, `other`) + replay | Síncrono, `cMotivo` fixo em `Outros`, **porém já cancela boleto Inter vinculado!** | Empate (cada um brilha num lado) |
| 13 | **NFS-e: `PortalSync` (ADN/NSU)** | Sincroniza notas/cancelamentos externos via `fetchByNsu` com backoff adaptativo | **Ausente** | **Corvo** |
| 14 | **NFS-e: Pré-cálculo (`calculate`)** | Endpoint completo `POST /v1/invoices/calculate` (mesmo motor da emissão) | Preview client-side (`estimateTaxPreview`) apenas no Faturamento Avulso (sem overrides de contrato) | **Corvo** |
| 15 | **NFS-e: Comércio Exterior (`comExt`)** | Implementado (NT 004 e NT 009, evita `E0330`) | **Ausente** | **Corvo** |
| 16 | **NFS-e: Mensagens de Rejeição** | Tradução amigável de códigos Sefin (`E0014`, `E0120`, `E0245`, `E0314`, `E0591`, etc.) | Mensagem crua da Receita + retry inteligente `E0120` sem IM + guia `E0116` | **Corvo** na amplitude; **Facila** no retry automático `E0120` |
| 17 | **NF-e (Modelo 55 — Mercadorias)** | Motor próprio em TS (12 SEFAZs, SVC, XMLDSig, `xmllint-wasm`, IBPT, DANFE, CC-e, Inutilização) — **só Simples/MEI, sem frete, homologação pendente** | **Inexistente** (apenas `stateRegistration` e `icmsTaxpayerIndicator` já preparados no schema de `issuers`/`clients`!) | **Corvo** (base técnica pronta p/ referência) |
| 18 | **NFC-e (Modelo 65 — Varejo)** | Motor próprio (SP, QR v3 sem CSC, offline `tpEmis=9`, DANFCE 80mm/A4) — homologação pendente | **Inexistente** | **Corvo** |
| 19 | **Consulta Cadastro SEFAZ (`ConsCad`)** | `CadConsultaCadastro4` em 10 autoridades (sugere IE e checa credenciamento) | **Inexistente** | **Corvo** |
| 20 | **Tabela IBPT (Lei 12.741/2012)** | Tabelas `.json.gz` por UF + script atualizador + cálculo exato por NCM/origem | Percentual manual no perfil ou fallback estático `13.45%` | **Corvo** |
| 21 | **Certificados A1: Criptografia & Segredo** | **Envelope Encryption** (DEK+KEK via HKDF), **write-only** (nunca exporta `.pfx`/senha) | AES-256-GCM com chave única estática, sem rotação, e **expõe `.pfx` + senha em plaintext via `GET` para `member`** | **Corvo** (gap crítico no Facila) |
| 22 | **Certificados A1: Validação & Alertas** | Match RSA modulus, CNPJ via OID ICP-Brasil `2.16.76.1.3.3` (+ alfanumérico), cadeia ICP-Brasil, cron de e-mail 30/7/0 dias | `parsePfx` valida senha/validade (engole msg de expirado), **sem check de CNPJ nem cadeia ICP-Brasil**, alertas só passivos na UI | **Corvo** |
| 23 | **Resiliência de Rede Gov** | Circuit breaker com quórum multi-tenant + `GovRateLimiter` + monitor multi-sonda + `gov-proxy` mTLS | Timeout simples (60s/90s), sem breaker, sem proxy | **Corvo** |
| 24 | **DANFS-e PDF** | `pdfkit` próprio com fontes LiberationSans | `pdfkit` v2 branded Facila (fontes Geist, QR Code, bloco IBS/CBS completo, auto-regeneração lazy) | **Facila** (design superior + IBS/CBS completo) |
| 25 | **CRM, Clientes & Contratos** | Diretório simples de tomadores (sem contratos nem reajustes) | **Completo:** CRM fiscal, endereços Mapbox/HERE, **Contratos recorrentes**, **Reajustes IPCA/IGPM/INPC/FIXO**, anexos PDF, overrides fiscais por contrato | **Facila** (muito superior) |
| 26 | **Faturamento em Lote (Billing Runs)** | Importação CSV/Excel + Agendamentos recorrentes | **Billing Runs** com preview de contratos elegíveis, deduplicação `(contract_id, competence_date)` + emissão em lote (ainda client-side) | Empate (Facila ganha no domínio de contratos; Corvo ganha na execução backend) |
| 27 | **Financeiro (AR / AP / Tesouraria)** | **Não possui** (foco fiscal puro) | **ERP Financeiro Completo:** Contas a Receber, Contas a Pagar com anexos/recorrência, Fornecedores, Plano de Contas hierárquico, Centros de Custo, Múltiplas Contas Bancárias | **Facila** |
| 28 | **Integração Bancária & Conciliação** | Apenas conectores de venda (Stripe/Woovi/etc.) para emitir nota | **Banco Inter mTLS completo** (Boleto+Pix híbrido, cálculo líquido pós-retenções, webhook de baixa, sync extrato/saldo, **importação OFX**, motor de **regras de conciliação**) | **Facila** |
| 29 | **Régua de Cobrança (Dunning) & 2ª Via** | Envio de e-mail da nota com link `/d/<token>` | **Régua automática D-X / D0 / D+X** (e-mail + link WhatsApp + log `billing_communications`) + **Portal Público `/cobranca/[token]`** (Boleto + Pix QR + DANFSe + XML juntos!) | **Facila** |
| 30 | **Relatórios Contábeis & Pacote Contador** | ZIP mensal com XMLs/PDFs + CSV resumo (NFS-e + NF-e + NFC-e) | **DRE Competência e Caixa**, **Fluxo de Caixa**, **Dashboard gerencial**, e **Pacote do Contador** com 6 planilhas contábeis/fiscais + XMLs/PDFs! | **Facila** (muito mais completo; falta só incluir NF-e e otimizar RAM/tempo) |
| 31 | **Controle de Teto MEI (R\$ 81k)** | Completo (interno + portal externo + manual + avisos 80%/100%) | **Ausente** | **Corvo** |
| 32 | **API Pública, SDKs & Webhooks de Saída** | OpenAPI 0.4.0 (113 ops), API Keys `test`/`live`, 9 SDKs, CLI, Webhooks HMAC + retry + anti-SSRF | **Ausente** | **Corvo** |
| 33 | **Agentes de IA (MCP + `llms.txt`)** | Servidor MCP remoto OAuth + 30+ tools + two-step `confirm: true` + `llms-full.txt` | **Ausente** | **Corvo** |
| 34 | **Importação de Planilhas na UI** | Upload CSV/Excel + revisão + emissão em lote | Apenas script CLI local (`import-clients-xlsx.mjs`) | **Corvo** |
| 35 | **Observabilidade & Auditoria** | OpenTelemetry + Pino + Sentry + métricas de pool DB + `account_audit` | **Zero** APM/logging estruturado/audit log genérico (6 `console.*` no repo todo) | **Corvo** |
| 36 | **Cobertura de Testes Automatizados** | **864 arquivos de teste** (679 API + 185 Web + Playwright E2E + integração fiscal) | **8 arquivos** unitários puros (0% em `server/nfse`, DAL, actions, Inter) | **Corvo** (abismo de maturidade) |
| 37 | **Governança Regulatória** | `fiscal-dates.json` + CI abrindo issues 30/7 dias antes de NTs e prazos | Manual | **Corvo** |
| 38 | **Precisão Monetária** | `decimal.js` + centavos inteiros + `numeric` como texto | `number` JS com `Math.round((v + Number.EPSILON) * 100) / 100` | **Corvo** |

---

## 3. Auditoria de Bugs Reais, Vulnerabilidades e Dívidas Técnicas no Código Atual do Facila

Esta lista foi levantada diretamente no código do `/Users/rogerio/Projetos/facila` durante a comparação com as invariantes do `corvo-nfse`. **Cada item abaixo é factual e verificável no arquivo e linha indicados:**

### Severidade CRÍTICA (Corrigir Imediatamente — P0)

#### 1. Exposição de Certificado A1 (`.pfx` e Senha em Texto Plano) para Qualquer `member`
- **Onde:** [src/app/api/issuers/[id]/certificate/route.ts](file:///Users/rogerio/Projetos/facila/src/app/api/issuers/%5Bid%5D/certificate/route.ts#L27-L57) e [src/server/policies/index.ts](file:///Users/rogerio/Projetos/facila/src/server/policies/index.ts#L85-L86).
- **Problema:** `GET /api/issuers/[id]/certificate` baixa o `.pfx` **descriptografado** e `GET /api/issuers/[id]/certificate?part=password` devolve `{ password: "..." }` em texto plano. A rota valida apenas `getIssuerById(id)`, cuja policy `"issuers:read"` retorna `ctx.kind === "company"` — liberando o certificado digital da empresa (que tem valor jurídico equivalente à assinatura do sócio-administrador na Receita Federal!) para **qualquer usuário `member`**, sem log de auditoria! *(Curiosamente, as credenciais do Banco Inter já foram corretamente restringidas via `"finance:credentials"` a `admin | super_admin`).*
- **Correção:** Restringir download/senha (se o recurso *"Compartilhar com contador"* realmente precisar existir) a `admin | super_admin` via nova policy `"issuers:credentials"`, registrar trilha de auditoria obrigatória com usuário/IP/timestamp, ou eliminar a exposição de `.pfx`/senha via API (padrão write-only do Corvo).

#### 2. Perda Silenciosa de NFS-e Já Autorizada na Receita Federal se `persistAuthorizedInvoice()` Falhar
- **Onde:** [src/server/nfse/emit-service-invoice.ts](file:///Users/rogerio/Projetos/facila/src/server/nfse/emit-service-invoice.ts#L968-L1050).
- **Problema:** Após `emitDpsWithProfile()` retornar sucesso (nota **já autorizada na Sefin**), o código chama `persistAuthorizedInvoice()` (gera DANFSe, faz upload no R2, executa transação no Postgres). Se qualquer passo dentro de `persistAuthorizedInvoice()` lançar um erro (ex.: timeout do R2, erro de disco/fonte do `pdfkit`, erro transitório do Neon), a execução cai no `catch (error)` da linha 987. Como esse erro de infra **não** possui `error.chaveAcesso` nem `error.xmlNfse`, `hasAuthorizedPayload` é `false` e `shouldReleaseReservedDps()` retorna **`true`** (linha 417)! Em consequência, o bloco das linhas 1012–1048 **devolve o `dpsNumber` para o contador, DELETA a linha de `service_invoices` e reseta `accounts_receivable.nfseStatus = "none"`** — jogando fora o XML e a chave de acesso de uma NFS-e válida já emitida na Receita Federal!
- **Correção:** Guardar `nfseResult` numa variável externa ao `try/catch` (ou separar o `try/catch` de emissão do `try/catch` de persistência) e, se `nfseResult` já existir quando ocorrer erro na persistência, **sempre** salvar `PERSIST_FAILED` com `chaveAcesso`, `xmlNfse` e `nDPS` — **jamais** liberar o `nDPS` ou deletar `service_invoices`!

#### 3. Risco Real de Emissão Duplicada de NFS-e Após Timeout / Erro de Rede / 5xx
- **Onde:** [src/server/nfse/emit-service-invoice.ts](file:///Users/rogerio/Projetos/facila/src/server/nfse/emit-service-invoice.ts#L1006-L1066) e [src/lib/account-receivable-nfse-eligibility.ts](file:///Users/rogerio/Projetos/facila/src/lib/account-receivable-nfse-eligibility.ts).
- **Problema:** Quando ocorre `TimeoutError`, `NetworkError`, `ServerError` ou `TooManyRequestsError`, o Facila corretamente não devolve o `dpsNumber`, mas grava `service_invoices.status = "rejected"` e `accounts_receivable.nfseStatus = "rejected"`, limpando `activeServiceInvoiceId = null`. Como `"rejected"` permite reemissão, o usuário clica em emitir novamente → o sistema reserva um **novo `dpsNumber`** sem nunca consultar `nfseClient.fetchDpsStatus(idDps)` → se a primeira tentativa chegou à Sefin antes do timeout, **duas NFS-es válidas são emitidas para a mesma cobrança**!
- **Correção:** Introduzir status `reconciliation_required` (ou usar o enum já existente `pending_retry`!), manter `activeServiceInvoiceId` apontando para a tentativa incerta, salvar `idDps` (e o XML assinado antes do envio!), e oferecer reconciliação automática + botão **"Conferir na Sefin"** (`fetchDpsStatus` + `fetchByChave`, com o workaround `E2400` de 42 dígitos descoberto no Corvo!).

---

### Severidade ALTA (Corrigir em Seguida — P0/P1)

#### 4. Tabela `nfse_retry_entries` Órfã e Sem Isolamento Multi-Tenant
- **Onde:** [src/server/db/schema/nfse-retry-entries.ts](file:///Users/rogerio/Projetos/facila/src/server/db/schema/nfse-retry-entries.ts), [src/server/nfse/retry-store.ts](file:///Users/rogerio/Projetos/facila/src/server/nfse/retry-store.ts) e [src/server/nfse/client.ts](file:///Users/rogerio/Projetos/facila/src/server/nfse/client.ts#L31).
- **Problema:** `postgresRetryStore` grava eventos pendentes (como cancelamentos `retry_pending`) numa tabela global **sem `company_id` nem `issuer_id`**, e **nenhum cron, route ou action em todo o Facila jamais chama `client.replayPendingEvents()`**. Além disso, `PostgresDpsCounter` ([dps-counter.ts](file:///Users/rogerio/Projetos/facila/src/server/nfse/dps-counter.ts)) é passado ao `NfseClient` mas nunca é usado pois `emitirDpsPronta` não chama o contador.

#### 5. Validação Incompleta de Certificados A1 e Inconsistência de Chave de Criptografia
- **Onde:** [src/app/api/issuers/[id]/certificate/route.ts](file:///Users/rogerio/Projetos/facila/src/app/api/issuers/%5Bid%5D/certificate/route.ts#L107-L113), [src/server/security/certificate-crypto.ts](file:///Users/rogerio/Projetos/facila/src/server/security/certificate-crypto.ts) e `.env.example`.
- **Problemas:**
  - Não verifica se o CNPJ do certificado (OID ICP-Brasil `2.16.76.1.3.3` / CN) bate com `issuer.cnpj` — o usuário pode subir o certificado da Empresa B na Empresa A!
  - O `catch` da linha 110 engole `ExpiredCertificateError` do `open-nfse`, exibindo `"Senha do certificado inválida ou arquivo corrompido"` para um certificado vencido.
  - Não valida cadeia ICP-Brasil e não possui cron de alerta por e-mail antes do vencimento (apenas banners passivos na UI).
  - `.env.example` documenta `FINANCE_ENCRYPTION_KEY`, mas o código ignora essa variável e usa `NFSE_CERT_ENCRYPTION_KEY` para tudo, sem suporte a rotação de chave (sem `keyId` ou Envelope Encryption).

#### 6. Race Condition de Emissão Simultânea e Gargalos de Execução Síncrona (60s Vercel)
- **Onde:** [src/server/nfse/emit-service-invoice.ts](file:///Users/rogerio/Projetos/facila/src/server/nfse/emit-service-invoice.ts#L644-L742), `src/hooks/use-nfse-batch-emission.ts`, `src/app/api/cron/*`, [src/server/reports/accountant-pack.ts](file:///Users/rogerio/Projetos/facila/src/server/reports/accountant-pack.ts).
- **Problemas:**
  - Checagem de `nfseStatus === "pending"` ocorre fora de transação/lock (`SELECT` → várias queries → `UPDATE`): dois cliques simultâneos ou duas abas podem disparar duas emissões concorrentes para o mesmo título.
  - Emissão em lote no faturamento roda num `for` sequencial no browser (fechou a aba = parou).
  - Crons `/api/cron/inter-sync` e `/api/cron/dunning` processam todas as empresas serialmente numa única função de 60s.
  - `accountant-pack.ts` carrega todos os XMLs e PDFs em memória e regenera DANFSes sequencialmente numa única requisição de 60s.

---

### Severidade MÉDIA (Melhorias de Integridade & Qualidade — P1)

| # | Problema Verificado no Código | Local Exato |
|---|---|---|
| **7** | **Discrepância `partially_paid`:** UI libera emissão de NFS-e para título parcialmente pago, mas o backend rejeita com `"account-not-pending"`. | `src/lib/account-receivable-nfse-eligibility.ts:8` vs `src/server/nfse/emit-service-invoice.ts:651` |
| **8** | **Número exibido errado no e-mail e portal 2ª via:** passa `invoice.dpsNumber` em vez do número real da NFS-e (`parseNfseNumberFromAccessKey(invoice.accessKey)`). | `src/server/billing/dispatch.ts:163`, `src/app/cobranca/[token]/page.tsx:97` |
| **9** | **`service_invoices` sem FKs:** `company_id`, `account_receivable_id` e `issuer_service_profile_id` não têm foreign keys (ao contrário das tabelas mais novas com FKs compostas). | `src/server/db/schema/service-invoices.ts:31-36` |
| **10** | **`dpsXmlKey` sempre `null`:** `emitServiceInvoiceForAccountReceivable` não passa `dpsXml` ao `persistAuthorizedInvoice`. | `src/server/nfse/emit-service-invoice.ts:968-979` |
| **11** | **Flag morta `autoSendOnBatchBilling`:** configurável em `/finance/settings`, mas nunca lida no fluxo de billing. | `src/server/db/schema/company-finance-settings.ts`, `src/actions/billing-runs.ts` |
| **12** | **Código morto `issnet-nfse.ts`:** `usesIssnetEmitter()` sempre retorna `false`, mantendo 303 linhas de emissão/cancelamento ISSNet não executadas (somente `consultarCadastroMunicipalIssuer` está ativo). | `src/lib/nfse-issnet.ts:6-8`, `src/server/nfse/issnet-nfse.ts` |
| **13** | **`auth.config.ts` `authorized` parcial:** só intercepta `/dashboard` e `/platform`; rotas como `/clients`, `/issuers`, `/billing` passam pelo `proxy.ts` até bater no DAL. | `src/server/auth/auth.config.ts`, `src/proxy.ts` |
| **14** | **Ausência de observabilidade, audit log e testes fiscais:** zero Sentry/Pino/OTel, zero log de ações críticas (`isActingAs`, certificado, cancelamento) e apenas 8 arquivos de teste (0% em `server/nfse` e `nfse-tax-calculator.ts`). | `src/**/*.test.ts` |
| **15** | **Precisão monetária em float JS:** `nfse-tax-calculator.ts` usa `number` + `Number.EPSILON` em vez de `decimal.js` / centavos inteiros. | `src/lib/nfse-tax-calculator.ts:11-13` |
