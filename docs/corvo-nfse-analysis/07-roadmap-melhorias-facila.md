# 07 — Roadmap Priorizado de Melhorias & Expansão do Facila ERP (P0 → P3)

Este plano consolida todas as descobertas da análise do `corvo-nfse` e da auditoria real do Facila em **4 ondas executáveis**, ordenadas por **redução de risco imediato → maturidade operacional → entrega de NF-e de equipamentos → diferenciação competitiva**.

---

## Visão Geral do Roadmap

```mermaid
flowchart LR
  P0["P0 · Blindagem Crítica<br/>(1–2 semanas)<br/>Segurança Cert A1 · Fix perda/duplicidade NFS-e · Bugs reais"]
  P1["P1 · Excelência Operacional<br/>(3–4 semanas)<br/>Outbox/Fila · Reconciliação · Substituição · PortalSync · Testes · OTel/Sentry"]
  P2["P2 · Venda de Equipamentos & NF-e<br/>(5–8 semanas)<br/>Catálogo Produtos · Pedidos · Motor NF-e 4.00 · DANFE · Eventos · Homologação"]
  P3["P3 · Diferenciais de Plataforma<br/>(Contínuo)<br/>RTC Oficial (MIT) · SVC/GovProxy · API Pública/Webhooks · MCP Facila · MEI"]

  P0 --> P1 --> P2 --> P3
```

---

## Fase P0 — Blindagem Crítica de Segurança e Confiabilidade Fiscal (1–2 semanas)

> **Objetivo:** eliminar riscos reais de vazamento de certificado A1, perda de NFS-e autorizada e emissão duplicada que já existem no código em produção/homologação hoje.

| # | Ação | Arquivos no Facila | Referência / Inspiração do Corvo | Critério de Aceite |
|---|---|---|---|---|
| **P0.1** | **Fechar vulnerabilidade do Certificado A1:** criar policy `"issuers:credentials"` restrita a `admin \| super_admin` (igual `finance:credentials`), bloquear `member` em `GET /api/issuers/[id]/certificate` (e avaliar remover `?part=password` para modelo write-only), além de gravar log de auditoria em toda leitura/upload/remoção. | `src/server/policies/index.ts`, `src/app/api/issuers/[id]/certificate/route.ts` | Modelo write-only + RBAC granular (`certificate.controller.ts`) | Usuário `member` recebe `403`; todo acesso admin gera evento auditável. |
| **P0.2** | **Corrigir bug de perda de NFS-e autorizada no `catch`:** isolar `emitDpsWithProfile()` de `persistAuthorizedInvoice()`. Se a Sefin já retornou `nfseResult` e o R2/DANFSe/DB falhar, **nunca** liberar `dpsNumber` nem deletar `service_invoices`; gravar `PERSIST_FAILED` com `chaveAcesso`, `xmlNfse` e `nDPS` garantidos. | `src/server/nfse/emit-service-invoice.ts` | Write-ahead + separação de fases (`nfse-workflow.service.ts`) | Teste unitário simulando falha do R2 após retorno da Sefin prova que a nota vai para recuperação e nunca é apagada. |
| **P0.3** | **Eliminar emissão duplicada pós-timeout (Reconciliação DPS):** em `TimeoutError`/`NetworkError`/`ServerError`/`TooManyRequestsError`, mover `service_invoices` e `accounts_receivable` para `pending_retry` (mantendo `activeServiceInvoiceId` e salvando `idDps` + XML assinado via `emitirDpsPronta(..., { dryRun: true })`). Criar ação **"Conferir na Sefin"** (`fetchDpsStatus` com workaround `E2400` 42 dígitos + `fetchByChave`) antes de jamais emitir novo `nDPS`. | `src/server/nfse/emit-service-invoice.ts`, `src/server/nfse/emit-dps-with-profile.ts`, `src/actions/service-invoices.ts` | `open-nfse.provider.ts` (`prepareEmission` + `dpsStatus` + `fetchDpsStatus`) | Simular timeout e clicar em reconciliar recupera a nota autorizada com o mesmo `nDPS`, sem criar segunda nota. |
| **P0.4** | **Lock de concorrência na emissão:** envolver a verificação `nfseStatus` + transição para `pending` + reserva de `dpsNumber` em transação com `SELECT ... FOR UPDATE` na linha de `accounts_receivable` (impedindo duplo clique simultâneo). | `src/server/nfse/emit-service-invoice.ts`, `src/server/dal/accounts-receivable.ts` | `InvoiceLifecycleService` (`SELECT FOR UPDATE`) | Duas requisições paralelas para o mesmo título geram apenas 1 emissão e 1 erro `nfse-emission-in-progress`. |
| **P0.5** | **Hardening no upload de Certificado A1:** validar match de CNPJ via OID ICP-Brasil `2.16.76.1.3.3` (+ fallback CN + suporte CNPJ alfanumérico), selecionar certificado casando módulo RSA (`key.n`), distinguir mensagem de certificado expirado vs senha inválida e criar cron de alerta de vencimento por e-mail (30/7/0 dias). | `src/server/nfse/certificate-provider.ts`, `src/app/api/issuers/[id]/certificate/route.ts`, `src/app/api/cron/` | `certificate-parser.service.ts`, `certificate-expiry.scheduler.ts` | Upload de cert de outro CNPJ é recusado com erro claro; cert vencido mostra mensagem específica; e-mail disparado a 30/7 dias. |
| **P0.6** | **Correções cirúrgicas rápidas:** (a) adicionar `companyId` e consumidor cron para `nfse_retry_entries`; (b) corrigir divergência `partially_paid` em `emit-service-invoice.ts:651`; (c) exibir `nNFSe` real (`parseNfseNumberFromAccessKey`) em `dispatch.ts` e `/cobranca/[token]`; (d) adicionar FKs faltantes em `service_invoices` via migration Drizzle; (e) limpar `FINANCE_ENCRYPTION_KEY` do `.env.example` ou implementar uso real + Envelope Encryption; (f) remover/isolar código morto `issnet-nfse.ts`. | Vários arquivos em `src/server/` e `drizzle/` | Auditoria comparativa (Doc 05) | Migration aplicada; `pnpm test` e `pnpm build` verdes. |

---

## Fase P1 — Robustez Operacional, Assincronismo e Qualidade Fiscal (3–4 semanas)

> **Objetivo:** levar o Facila do nível "funciona bem em baixa escala" para **nível produção bancária/fiscal** com observabilidade, testes e resiliência.

1. **Arquitetura Assíncrona com Outbox (Adeus dependência de aba aberta e limite de 60s!):**
   - Criar tabela `fiscal_outbox_jobs` (padrão `FOR UPDATE SKIP LOCKED` com `lease_until`, `attempts`, `dedupe_key`, `status`).
   - Migrar **emissão em lote de faturamento (`/billing/[id]`)**, **reconciliação NFS-e**, **envio de e-mails em lote**, **régua de dunning**, **sync Inter** e **geração de Pacote do Contador grande** para execução em background (via QStash/Inngest/Trigger.dev na Vercel **OU** um Worker Node.js dedicado compartilhando o repo do Facila).
   - Ativar de verdade a flag `companyFinanceSettings.autoSendOnBatchBilling`.
2. **Novas Capacidades NFS-e (já prontas dentro do `open-nfse@0.12.0-rc.2`!):**
   - **Substituição de NFS-e (`client.substituir()` — evento 105102)** com UI em `/service-invoices/[id]`.
   - **Motivo selecionável no Cancelamento** (`ErroEmissao`, `ServicoNaoPrestado`, `Outros`).
   - **Tradução amigável de rejeições Sefin** (`E0014`, `E0120`, `E0015`, `E0174`, `E0175`, `E0245`, `E0314`, `E0330`, `E0591`) na UI e nos e-mails.
   - **Status de adesão do município (`consultarConvenio`)** salvo e visível no cadastro do emissor (`/issuers/[id]`).
   - **`PortalSync` (`fetchByNsu` ADN):** sincronizar cancelamentos/notas feitos fora do Facila para manter o ERP e o Pacote do Contador 100% fiéis à Receita.
3. **Observabilidade, Segurança Avançada e Qualidade:**
   - Integrar **Pino** (logs JSON estruturados com redação automática de CPF/CNPJ/senhas/XML) + **Sentry** (rastreamento de exceções em produção).
   - Criar tabela **`audit_logs`** registrando ações críticas (`super_admin` `isActingAs`, upload/acesso certificado, emissão/cancelamento fiscal, alteração de credenciais bancárias/fiscais).
   - **Envelope Encryption (DEK+KEK via HKDF)** com `keyVersion` para permitir rotação de chave sem downtime.
   - **Avaliar PostgreSQL RLS no Neon** usando o padrão transaction-local `set_config('app.current_tenant_id', ..., true)` compatível com PgBouncer Transaction Pooling + role runtime sem `BYPASSRLS`.
   - **Suíte de testes automatizados (`vitest`)** cobrindo 100% de `nfse-tax-calculator.ts` (migrando para `decimal.js`!), `build-ibs-cbs.ts`, `emit-service-invoice.ts` (com `NfseClientFake` do `open-nfse/testing`!), `certificate-crypto.ts` e rotas críticas.
   - Adotar **`docs/fiscal/fiscal-dates.json`** com alertas automáticos de prazos da Reforma Tributária e NT 009.

---

## Fase P2 — Novo Módulo de Equipamentos, Pedidos de Venda e NF-e Modelo 55 (5–8 semanas)

> **Objetivo:** habilitar emissão completa de **NF-e (Modelo 55)** para venda, devolução e remessa de equipamentos, 100% integrada ao CRM, Financeiro, Banco Inter, Portal 2ª Via e Pacote do Contador do Facila.

### Sub-etapas Recomendadas

| Etapa | Semanas | Entregáveis Concretos |
|---|---|---|
| **P2.1 — Fundações & Cadastros** | Sem. 1–2 | Migrations Drizzle + 1:1 (`schema/schemas/dal/actions`): `issuer_nfe_settings`, `products` (equipamentos com SKU, NCM, CEST, origem, CFOP interno/interestadual, peso, `tracksSerialNumber`, garantia), `fiscal_number_sequences`. UI `/products` + aba **NF-e** em `/issuers/[id]` com **Consulta Cadastro SEFAZ (`CadConsultaCadastro4`)**. |
| **P2.2 — Transporte SEFAZ & Assinatura (Spike Real!)** | Sem. 2–3 | Implementar `src/server/nfe/sefaz/`: `soap-client.ts` (`undici` **HTTP/1.1**, mTLS, cadeia **ITI ICP-Brasil**), `xml-signer.ts` (`xml-crypto` C14N+RSA-SHA1 + assinatura estrutural p/ dry-run), `schema-validator.ts` (`xmllint-wasm` + **XSDs `PL_010h_v1.03`**), `endpoints.ts` (12 autoridades / 27 UFs), `access-key.ts` (44 dígitos + CNPJ alfanumérico). **Rodar spike real em homologação com certificado A1 + IE real (`NFeStatusServico4` cStat 107 + autorização cStat 100)!** |
| **P2.3 — XML Builder, IBPT, DANFE e Eventos** | Sem. 3–5 | Builder completo NF-e 4.00 (Simples/MEI CSOSN `101/102/400/500`, **Transporte `modFrete`+`transporta`+`vol`**, **Duplicatas `<cobr>`**, **`infAdProd` serial/IMEI**, **Devolução `finNFe=4`+`NFref`**), tabela **IBPT** por UF (`vTotTrib` Lei 12.741), **DANFE A4 Facila** (`pdfkit` + Code128C), eventos **Cancelamento (`110111`)**, **CC-e (`110110`)**, **Inutilização (`NFeInutilizacao4`)** + query de lacunas. |
| **P2.4 — Pedidos de Venda & Integração Total ERP** | Sem. 5–6 | Tabelas `sales_orders` + `sales_order_items` + UI `/sales` e `/product-invoices` (`/new`, `/[id]`, `/number-gaps`). Geração automática de parcelas em `accounts_receivable` + Boleto/Pix Inter + exposição de **DANFE + XML NF-e** no Portal `/cobranca/[token]`, nos e-mails e no **Pacote do Contador** (`nfe/` + `resumo_fiscal_nfe.csv`). |
| **P2.5 — Regime Normal (`CRT 3`) & Homologação End-to-End** | Sem. 6–8 | Motor tributário `CRT 3` (Lucro Presumido/Real: ICMS próprio CST `00/20/40/41/60`, **DIFAL `ICMSUFDest`**, IPI, PIS/COFINS próprio). Executar roteiro completo de homologação (autorização, rejeição + correção/reenvio no mesmo número, timeout + reconciliação, cancelamento, 2x CC-e, inutilização, devolução) antes de liberar `producao` com feature flag por emissor! |

> **Atalho Opcional de Negócio:** caso exista urgência comercial para emitir a primeira NF-e de equipamento em **2 semanas** antes de concluir P2.2/P2.3, mantenha a porta `ProductInvoiceGateway` e plugue temporariamente um adapter de gateway fiscal (ex.: Nuvem Fiscal / Focus NFe) durante P2.1 + P2.4, migrando depois para o `SefazDirectGateway` sem alterar nenhuma tela, tabela ou fluxo comercial do Facila!

---

## Fase P3 — Diferenciais Competitivos Inspirados no `corvo-nfse` (Médio/Longo Prazo)

1. **Calculadora RTC Oficial da Receita Federal (MIT) para 2027+:**
   - Subir o container oficial `ReceitaFederal/calculadora-rtc-regime-regular` (licença MIT, versão pinada com healthcheck e circuit breaker) para oferecer **pré-cálculo exato de IBS/CBS** no Facila (preenchendo inclusive a coluna `accounts_receivable.split_ibs_cbs_amount` que já existe no schema!) e **reconciliação pós-autorização** contra a Sefin/SEFAZ!
2. **Resiliência Governamental Avançada:**
   - Contingência automática **SVC-AN / SVC-RS** para NF-e (com regra de nunca trocar chave de nota já transmitida).
   - **Proxy governamental (`gov-proxy`)** minimalista em IP brasileiro para failover transparente quando rotas internacionais da nuvem forem bloqueadas pelo SERPRO/SEFAZ (mantendo mTLS ponta a ponta).
   - Circuit breaker por autoridade com quórum multi-tenant + rate limiter distribuído por host gov.
3. **Abertura de Ecossistema (API + Webhooks + MCP do Facila):**
   - **API REST v1 com API Keys** (separação `test`/`live` + `Idempotency-Key`) e **Webhooks de saída assinados (HMAC-SHA256)** com anti-SSRF e retry exponencial.
   - **Servidor MCP do Facila (OAuth + `confirm: true`):** permitir que gestores e contadores usem Claude/Cursor para consultar DRE, inadimplência, gerar cobranças, emitir NFS-e/NF-e de equipamentos e baixar o Pacote do Contador com segurança.
4. **Automação Comercial & Experiência:**
   - **Monitor de Teto Anual do MEI (R\$ 81k proporcional)** integrado às NFS-es + NF-es + `PortalSync`.
   - **Importação de planilhas CSV/Excel na UI** (clientes, catálogo de equipamentos e pedidos/notas em lote com tela de revisão).
   - **Links permanentes de download revogáveis** (sem depender apenas de anexos pesados em e-mail).
   - **Conectores de pagamento/e-commerce** (Stripe, Woovi, Mercado Pago, Shopify/Nuvemshop) usando a arquitetura **Inbox + Adapter/Registry + Pedido Congelado** estudada no Corvo.
