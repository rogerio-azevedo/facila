# 06 — Blueprint Arquitetural: Produtos, Venda de Equipamentos e NF-e (Modelo 55) no Facila ERP

Este documento projeta a **arquitetura completa (clean-room, zero risco AGPL-3.0)** para implementar a **emissão de NF-e (Modelo 55) voltada à venda e movimentação de equipamentos** dentro do Facila ERP, seguindo 100% das convenções do projeto (`project-conventions`: Next 16, Drizzle + migrations versionadas, padrão 1:1 `schema/schemas/dal/actions`, `companyId`, `policies/`, `<PageHeader />`, `server-only` e Cloudflare R2).

---

## 1. Por que o Facila Tem Uma Vantagem Enorme Ao Construir NF-e Nativa

Diferente de uma API fiscal isolada, o Facila **já possui metade do ecossistema pronto**:
- `issuers` **já tem** `stateRegistration`, `taxRegime` (`mei`, `simples_nacional`, `lucro_presumido`, `lucro_real`), `codMunicipioIbge`, endereço completo em `addresses` e certificado digital A1 criptografado no R2!
- `clients` **já tem** `stateRegistration`, `icmsTaxpayerIndicator` (`taxpayer | exempt | non_taxpayer` → mapeia 1:1 para `indIEDest = 1 | 2 | 9` da NF-e!), `document`, `personType`, `taxRegime` e endereços em `addresses`!
- `accounts_receivable` + `bank_accounts` + **Banco Inter** já geram boletos/Pix, fazem liquidação via webhook e alimentam **DRE** e **Fluxo de Caixa**!
- `/cobranca/[token]` (Portal 2ª Via) e `accountant-pack.ts` (Pacote do Contador) já entregam documentos fiscais + cobrança ao cliente e ao contador!

Isso significa que, ao conectar **Catálogo de Equipamentos → Pedido de Venda → NF-e 4.00 → Contas a Receber + Boleto Inter**, o Facila entrega um fluxo integrado que **nenhuma API fiscal pura (como o Corvo) oferece**.

---

## 2. Arquitetura Modular: Porta `ProductInvoiceGateway` + Motor SEFAZ Nativo

```mermaid
flowchart TB
  subgraph UI["App Router (Next.js 16)"]
    P1["/products — Catálogo de Equipamentos"]
    P2["/sales — Pedidos de Venda"]
    P3["/product-invoices — NF-e Emitidas & Lacunas"]
    P4["/issuers/[id] — Aba Configuração NF-e + Consulta SEFAZ"]
  end

  subgraph APP["Server Actions & Orquestração"]
    ACT["actions/sales-orders.ts · actions/product-invoices.ts"]
    ORQ["server/nfe/emit-product-invoice.ts<br/>(Validação · Cálculo · Write-Ahead · Transições)"]
    FIN["Geração automática de accounts_receivable<br/>+ Boleto Inter + cobr/dup na NF-e"]
  end

  subgraph ENGINE["Motor NF-e Clean-Room (src/server/nfe/)"]
    CALC["Tax Engine Produtos<br/>Fase 1: Simples/MEI (CSOSN 101/102/400/500) + IBPT<br/>Fase 2: Presumido/Real (ICMS CST, DIFAL, ST, IPI, PIS/COFINS)"]
    BUILD["XML Builder NF-e 4.00<br/>ide · emit · dest · det(+infAdProd) · total · transp · cobr · pag · infAdic"]
    XSD["XSD Validator (xmllint-wasm + PL_010h_v1.03)"]
    SIGN["XMLDSig Enveloped Signer (xml-crypto: C14N + RSA-SHA1)"]
    DANFE["DANFE A4 Generator (pdfkit + Code128C · Brand Facila)"]
  end

  subgraph PORT["Porta ProductInvoiceGateway (Ports & Adapters)"]
    GW_SEFAZ["SefazDirectGateway (Padrão Soberano)<br/>SOAP 1.2 · undici HTTP/1.1 · mTLS · ICP-Brasil<br/>12 Autoridades (27 UFs) + SVC-AN/SVC-RS + ConsCad4"]
    GW_EXT["ExternalFiscalGateway (Opcional p/ Go-Live em 2 sem.)<br/>Focus NFe / Nuvem Fiscal atrás da mesma interface"]
  end

  UI --> ACT --> ORQ
  ORQ --> FIN
  ORQ --> CALC --> BUILD --> XSD --> SIGN --> PORT
  PORT --> DANFE
```

### Stack de Bibliotecas (100% MIT / BSD — Zero AGPL!)
- **Já instaladas no Facila:** `pdfkit`, `qrcode`, `zod`, `drizzle-orm`, `jszip`, `@aws-sdk/client-s3`.
- **Adicionar via `pnpm add`:**
  - `decimal.js` (MIT) — aritmética monetária e alíquotas exatas sem erro de ponto flutuante;
  - `xml-crypto` (MIT) — assinatura XMLDSig Enveloped (`infNFe`, `infEvento`, `infInut`);
  - `xmllint-wasm` (MIT) — validação XSD local contra o pacote oficial `PL_010h_v1.03` da SEFAZ (inclusive já listado em `serverExternalPackages` no `next.config.ts`!);
  - `fast-xml-builder` + `fast-xml-parser` (MIT) — serialização determinística sem espaços extras e parsing seguro de respostas SOAP;
  - `node-forge` (BSD-3) — extração PKCS#12 com match de RSA modulus + OID ICP-Brasil `2.16.76.1.3.3`;
  - `undici` (MIT) — cliente HTTPS mTLS com `allowH2: false` + `ALPNProtocols: ['http/1.1']` e cache LRU de agentes;
- **Assets Públicos Oficiais (Domínio Público / Dados Oficiais):**
  - Schemas XSD `PL_010h_v1.03` baixados do **Portal Nacional da NF-e** (`nfe.fazenda.gov.br`);
  - Cadeia de certificados raiz/intermediários **ICP-Brasil** baixada do **ITI** (`acraiz.icpbrasil.gov.br`);
  - Tabelas **IBPT** por UF (atualizadas semestralmente, armazenadas em `src/data/ibpt/` ou R2).

---

## 3. Modelagem de Banco de Dados (Drizzle — Padrão 1:1 do Facila)

Seguindo rigorosamente `project-conventions` (cada `pgTable` com seus 4 arquivos `db/schema/<nome>.ts`, `schemas/<nome>.ts`, `dal/<nome>.ts`, `actions/<nome>.ts`, todos com `companyId` e FKs compostas):

### 3.1 Configuração NF-e por Emissor: `issuer_nfe_settings`
Separa a configuração de mercadorias da tabela `issuers` (mantendo `issuers` enxuta e permitindo habilitar NF-e apenas nos emissores com Inscrição Estadual):
- `issuerId` (PK, FK `issuers.id` cascade), `companyId` (FK `companies.id` cascade)
- `crt`: `smallint` — **`1` (Simples Nacional), `2` (Simples Excesso Sublimite), `3` (Regime Normal — Presumido/Real), `4` (MEI)** *(diferente do Corvo, já nasce suportando CRT 3!)*
- `nfeEnvironment`: `'homologacao' | 'producao'` (independente do ambiente de NFS-e!)
- `defaultSeries`: `integer` (0–999, default `1`)
- `nextNfeNumber`: `integer` (default `1` — ou em tabela `fiscal_number_sequences` por `(issuer_id, environment, model, series)` para suportar múltiplas séries!)
- `defaultNatOp`: `varchar(60)` (default `'Venda de mercadoria'`)
- `defaultCsosn`: `varchar(3)` (`101`, `102`, `103`, `300`, `400`, `500`, `900`) — para CRT 1/4
- `defaultIcmsCst`: `varchar(2)` (`00`, `10`, `20`, `40`, `41`, `60`, `90`) — para CRT 3
- `defaultOrigin`: `smallint` (`0..8`, default `0`)
- `pCredSn`: `numeric(7, 4)` (alíquota de crédito ICMS SN para CSOSN 101)
- `defaultPisCst` / `defaultCofinsCst`: `varchar(2)` (ex.: `49` SN, `01` Presumido/Real)
- `defaultIpiCst` / `defaultIpiCenq`: `varchar(2)` / `varchar(3)` (ex.: `53` / `999`)
- `respTecCnpj`, `respTecContact`, `respTecEmail`, `respTecPhone` (Responsável Técnico — exigido por diversas UFs no `<infRespTec>`!)
- `ieCheckStatus`, `ieCheckMessage`, `ieCheckedAt` (resultado da última `CadConsultaCadastro4` na SEFAZ!)
- `enabledAt`

### 3.2 Catálogo de Equipamentos & Produtos: `products`
Tabela pensada especificamente para empresas que vendem/instalam equipamentos:
- `id`, `companyId` (FK `companies`), `status` (`active | inactive`), `archivedAt`
- **Identificação Comercial:** `sku` (unique por `companyId`), `name` (`varchar(120)` — limite oficial `xProd`), `description`, `brand`, `modelName`, `gtin` (`varchar(14)` ou `null` → `'SEM GTIN'`), `unit` (`varchar(6)`, ex.: `'UN'`, `'PC'`, `'KIT'`), `unitPrice` (`numeric(15,4)`), `costPrice` (`numeric(15,4)`)
- **Logística & Equipamento:** `netWeightKg` (`numeric(12,3)`), `grossWeightKg` (`numeric(12,3)`), `tracksSerialNumber` (`boolean` — habilita captura de **Número de Série / IMEI / MAC** nos itens da venda!), `warrantyMonths` (`integer`)
- **Perfil Fiscal Padrão do Produto:**
  - `ncm` (`char(8)` — validado!)
  - `cest` (`char(7)`, opcional — obrigatório para mercadorias com ST; quando presente exige `indEscala = 'S'`)
  - `origin` (`smallint`, `0..8`: `0` Nacional, `1`/`2` Estrangeira, etc. — crucial para equipamentos eletrônicos importados!)
  - `cfopInternal` (`char(4)`, ex.: `5102` revenda, `5405` ST, `5101` fabricação)
  - `cfopInterstate` (`char(4)`, ex.: `6102`, `6404`, `6108` não contribuinte)
  - `csosn` (`varchar(3)` — para Simples/MEI)
  - `icmsCst` (`varchar(2)`) + `icmsRate` (`numeric(6,4)`) + `icmsReductionPercent` (`numeric(6,4)`) — para Presumido/Real
  - `ipiCst` (`varchar(2)`) + `ipiRate` (`numeric(6,4)`) + `ipiCenq` (`varchar(3)`)
  - `pisCst` (`varchar(2)`) + `cofinsCst` (`varchar(2)`)
  - `ibsCbsCst` / `cClassTrib` (preparo futuro para Reforma Tributária 2027 na NF-e!)
- **Vínculo Financeiro:** `defaultCategoryId` (FK `financial_categories` — ex.: *"Receita de Venda de Equipamentos"* no DRE!)

### 3.3 Pedido de Venda de Equipamentos: `sales_orders` + `sales_order_items`
Ponte comercial entre o Cliente, os Equipamentos, o Financeiro (`accounts_receivable` + Boleto Inter) e a NF-e:
- **`sales_orders`:** `id`, `companyId`, `orderNumber` (sequencial por empresa), `clientId`, `issuerId`, `operationType` (`sale | return | comodato | warranty_shipment | demonstration`), `natOp`, `status` (`draft | confirmed | invoiced | canceled`), `freightMode` (`0|1|2|3|4|9`), `carrierName`, `carrierDocument`, `carrierIe`, `carrierAddress`, `carrierCity`, `carrierUf`, `carrierPlate`, `volumesCount`, `volumesSpecies` (`'CAIXA'`, `'VOLUME'`), `volumesBrand`, `netWeightKg`, `grossWeightKg`, `freightAmount`, `insuranceAmount`, `discountAmount`, `otherAmount`, `totalProductsAmount`, `totalOrderAmount`, `paymentMethod`, `installmentsCount`, `firstDueDate`, `bankAccountId`, `categoryId`, `costCenterId`, `additionalInfo`, `activeProductInvoiceId`.
- **`sales_order_items`:** `id`, `companyId`, `salesOrderId`, `productId`, `lineNumber`, `sku`, `description`, `ncm`, `cest`, `cfop`, `unit`, `quantity` (`numeric(15,4)`), `unitPrice` (`numeric(21,10)`), `discount`, `freight`, `insurance`, `other`, `serialNumbers` (`text[]` — injetado automaticamente em `<infAdProd>` na NF-e e impresso no DANFE!), snapshot fiscal do item (`origin`, `csosn`, `icmsCst`, alíquotas).

> **Integração financeira matadora:** ao confirmar um `sales_order` parcelado em 3x, o Facila gera automaticamente **3 títulos em `accounts_receivable`** (com `salesOrderId`, `installmentNumber`/`installmentTotal`, vencimentos e boletos/Pix no Banco Inter) e popula o grupo **`<cobr><fat>` + `<dup>`** da NF-e com exatamente os mesmos vencimentos e valores!

### 3.4 Documentos Fiscais de Mercadoria: `product_invoices`, `product_invoice_items`, `product_invoice_events`, `product_invoice_inutilizations`
- **`product_invoices`:**
  - `id`, `companyId`, `issuerId`, `clientId`, `salesOrderId` (nullable — permite NF-e avulsa ou a partir de pedido!), `environment` (`homologacao | producao`), `model` (`55`), `series`, `number`, `accessKey` (`char(44)`), `cNf` (`char(8)`), `tpEmis` (`1 | 6 | 7`), `finNfe` (`1 | 2 | 3 | 4`), `referencedAccessKey` (`char(44)`, para devolução `finNFe=4`!), `natOp`, `idDest` (`1 | 2 | 3`), `indFinal` (`0 | 1`), `indPres` (`0..9`), `issuedAt`.
  - **Estado e Resiliência:** `status` (`draft | queued | processing | authorized | rejected | denied | retry_pending | reconciliation_required | manual_review | cancelling | cancelled | discarded`), `idempotencyKey`, `requestHash`, `transmittedAt` (gravado **antes** do SOAP!), `authority` (`SP`, `MT`, `SVRS`, `SVCAN`...), `cStat`, `xMotivo`, `protocol`, `authorizedAt`, `reconcileAttempts`, `nextCheckAt`.
  - **Arquivos R2 + Snapshots:** `signedXmlKey`, `nfeProcXmlKey`, `danfePdfKey`, `recipientSnapshot` (jsonb), `totalsSnapshot` (jsonb: `vProd`, `vDesc`, `vFrete`, `vSeg`, `vOutro`, `vIcms`, `vIcmsUfDest`, `vSt`, `vIpi`, `vPis`, `vCofins`, `vTotTrib`, `vNF`), `transportSnapshot` (jsonb), `paymentSnapshot` (jsonb), `billingDuplicatesSnapshot` (jsonb — `cobr`).
- **`product_invoice_items`:** espelho imutável de cada `<det>` (quantidades e preços em `numeric` sem float, `infAdProd` com serial/IMEI, e `taxSnapshot` jsonb com cálculo IBPT + ICMS/CSOSN/DIFAL/IPI/PIS/COFINS).
- **`product_invoice_events`:** histórico de **Cancelamento (`110111`)** e **Cartas de Correção (`110110`, `nSeq` 1..20)** com `status`, `protocol`, `cStat`, `xMotivo`, `justificationOrText`, `procEventoXmlKey`.
- **`product_invoice_inutilizations`:** registro de faixas inutilizadas (`series`, `startNumber`, `endNumber`, `year`, `justification`, `status`, `protocol`, `cStat`, `procInutXmlKey`).
- **`fiscal_number_sequences`:** controle atômico (`UPDATE ... SET current_number = current_number + 1 RETURNING`) por `(companyId, issuerId, environment, model, series)` — serve NF-e (55) e futuras evoluções sem lock global na tabela `issuers`.

---

## 4. Cobertura Tributária Real para Equipamentos (Em 2 Fases Incrementais)

### Fase 1 — MVP Equipamentos (Simples Nacional & MEI — `CRT 1` e `4`)
Já nasce **superior ao Corvo** para venda de equipamentos:
1. **Regimes/CSOSN:** `101` (com crédito `pCredSN`/`vCredICMSSN`), `102` (sem crédito), `400` (não tributada — essencial para remessas/comodato/garantia!), `500` (ICMS-ST cobrado anteriormente — muito comum na revenda de equipamentos eletrônicos/eletrônica de consumo!), `900` (outros).
2. **IBPT automático por UF/NCM/origem:** preenche `vTotTrib` e legenda legal da Lei 12.741/2012 no DANFE.
3. **Transporte Completo (`<transp>`):** `modFrete` (`0`, `1`, `2`, `3`, `4`, `9`), `<transporta>` (CNPJ/CPF, nome, IE, endereço, cidade, UF) e `<vol>` (quantidade, espécie, marca, peso líquido/bruto).
4. **Fatura e Duplicatas (`<cobr>`):** gerado automaticamente das parcelas em `accounts_receivable` + formas de pagamento (`<pag>` com `tPag`: `15` Boleto, `17` Pix, `03`/`04` Cartão com `card/tpIntegra`, `90` Sem Pagamento para remessa/comodato!).
5. **Rastreabilidade de Equipamentos (`<infAdProd>`):** imprime automaticamente `"N/S: ABC123, DEF456 | Garantia: 12 meses"` no XML e no DANFE.
6. **Operações suportadas desde a Fase 1:** Venda normal (`finNFe=1`, CFOP `5102`/`6102`/`5405`), Remessa em Comodato/Garantia/Demonstração (CFOP `5908`/`6908`/`5915`/`5912` com `CSOSN 400` e `tPag=90`) e **Devolução (`finNFe=4` + `<NFref><refNFe>`)**!
7. **Ciclo completo de eventos:** Pré-validação XSD (`validate`), Emissão com write-ahead + reconciliação, Reenvio corrigido com o mesmo número, Descarte, Cancelamento (`110111`), Carta de Correção (`110110`), Inutilização (`NFeInutilizacao4` + tela de lacunas) e DANFE A4 branded Facila!

### Fase 2 — Regime Normal (Lucro Presumido & Lucro Real — `CRT 3`)
Essencial para clientes maiores do Facila:
1. **ICMS Próprio (`CST 00`, `20`, `40`, `41`, `60`, `90`):** cálculo de `vBC`, `pICMS`, `vICMS`, `pRedBC` e tabela de alíquotas interestaduais (7% Sul/Sudeste → Norte/Nordeste/CO/ES; 12% demais; 4% para importados origem 1/2/3/8 pela Resolução Senado 13/2012!).
2. **DIFAL Interestadual (`<ICMSUFDest>`, EC 87/2015 / LC 190/2022):** obrigatório quando empresa CRT 3 vende equipamento para **consumidor final não contribuinte (`indFinal=1`, `indIEDest=9`) em outra UF (`idDest=2`)** — calcula `vBCUFDest`, `pFCPUFDest`, `pICMSUFDest`, `pICMSInter`, `pICMSInterPart=100%`, `vFCPUFDest` e `vICMSUFDest` + totalização em `ICMSTot`!
3. **IPI (`CST 50`, `51`, `53`, `99` + `cEnq`):** para equipamentos industrializados/importados.
4. **PIS e COFINS Próprios (`CST 01`, `04`, `06`, `07`, `49`):** alíquotas Cumulativo (0,65% / 3,00% — Lucro Presumido) ou Não Cumulativo (1,65% / 7,60% — Lucro Real), já presentes em `issuers.pisCofinsRegime`!
5. **Reforma Tributária na NF-e (NT 2025.002 / NT 2026.005):** grupo `IBSCBS` por item e total quando entrar em vigor obrigatório.

---

## 5. Integração Completa com o Restante do Facila

| Módulo Existente no Facila | Integração com o Novo Módulo NF-e |
|---|---|
| **`issuers`** (`/issuers/[id]`) | Nova aba **"NF-e (Mercadorias)"**: IE, botão *"Consultar Cadastro na SEFAZ"* (`CadConsultaCadastro4`), CRT, série, próximo número, `pCredSN`, responsável técnico, ambiente homologação/produção independente da NFS-e. |
| **`clients`** (`/clients/[id]`) | Já possui `stateRegistration` e `icmsTaxpayerIndicator`! Apenas reforçar validação de IE por UF (`indIEDest=1` exige IE válida; `indIEDest=9` omite IE) e endereço com `codMunicipioIbge` obrigatório. |
| **`accounts_receivable` & Inter** | Pedidos de venda geram parcelas em `accounts_receivable` (`origin: 'sales_order'`), que geram boletos/Pix no Inter normalmente. Cancelar a NF-e pode oferecer cancelamento coordenado dos boletos em aberto (mesmo padrão já existente na NFS-e!). |
| **Portal Público `/cobranca/[token]`** | Além de `danfse.pdf` e `nfse.xml`, exibir botões **"Baixar DANFE (PDF)"** e **"Baixar XML NF-e"** quando o título estiver vinculado a uma `product_invoice` autorizada! |
| **E-mail de Cobrança (`dispatch.ts`)** | Enviar DANFE + XML NF-e + Boleto/Pix (ou links diretos revogáveis no padrão do Corvo para evitar problemas de tamanho/deliverability com anexos pesados!). |
| **Pacote do Contador (`accountant-pack.ts`)** | Adicionar pastas `nfe/autorizadas/{xml,pdf}/`, `nfe/canceladas/{xml,pdf}/`, `nfe/eventos/` (CC-e + Cancelamentos), `nfe/inutilizacoes/` e planilha `planilhas/resumo_fiscal_nfe.csv`! |
| **DRE & Relatórios** | Separar automaticamente receita de serviços vs receita de venda de equipamentos via `financial_categories` (`defaultCategoryId` do produto). |
| **Sidebar (`app-sidebar.tsx`)** | Grupo **Comercial**: adicionar **Produtos** (`/products`) e **Pedidos de Venda** (`/sales`). Grupo **Fiscal**: evoluir para **Notas de Serviço (NFS-e)** (`/service-invoices`), **Notas de Produto (NF-e)** (`/product-invoices`, incluindo sub-rota `/number-gaps`) e **Emissores** (`/issuers`). |

---

## 6. Nota Crítica de Infraestrutura (Vercel 60s vs Worker Assíncrono)

Para operar **NF-e + NFS-e em lote + Reconciliação + Portal Sync + Pacote do Contador** com confiabilidade empresarial:
- **Curto prazo (na Vercel atual):** é possível emitir NF-e unitária síncrona (`indSinc=1` na SEFAZ leva normalmente 0,5s–3s!) com **write-ahead obrigatório no Postgres** + reconciliação por Vercel Cron (`/api/cron/fiscal-reconcile` a cada 5 min) + `export const maxDuration = 60` nas Server Actions/rotas.
- **Médio prazo (Recomendado ao escalar):** introduzir um mecanismo assíncrono real (Outbox no Neon Postgres + **Upstash QStash / Trigger.dev / Inngest** compatível com serverless, **OU** um pequeno **Worker Node.js dedicado em container VPS/Railway/Fly.io** compartilhando o mesmo repo/schema Drizzle com `BullMQ + Redis`, que inclusive destrava: (1) zero timeout de 60s, (2) hospedagem da **Calculadora RTC oficial MIT** em rede privada, e (3) IP brasileiro fixo ou `gov-proxy`!).
