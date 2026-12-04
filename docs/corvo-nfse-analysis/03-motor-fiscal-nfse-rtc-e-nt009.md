# 03 — Auditoria do Motor NFS-e, Reforma Tributária (RTC), NT 009 e Portal Sync

Este documento aprofunda como o `corvo-nfse` estruturou a emissão de **NFS-e no Padrão Nacional**, a preparação para a **Reforma Tributária (IBS/CBS — LC 214/2025)**, a transição da **NT 009/2026**, o uso da biblioteca **`open-nfse`** e os recursos satélites (`PortalSync`, Teto MEI, Comércio Exterior).

---

## 1. Arquitetura do Motor Fiscal NFS-e (`FiscalEngine`)

Ao contrário de uma função monolítica que calcula tributos e já chama a Sefin na sequência, o Corvo separa o fluxo em **3 fases desacopladas** (`api/src/modules/invoice/application/fiscal/`):

```mermaid
flowchart LR
  subgraph F1["1. Pipeline Fiscal (Determinístico / Pré-emissão)"]
    S1["CompanyFiscalProfileStep<br/>(vigente na competência)"]
    S2["ServiceTaxClassifierStep<br/>(cTribNac / NBS / CST / cClassTrib)"]
    S3["TaxApplicabilityStep<br/>(Strategy: MEI / Simples / Regular)"]
    S4["LegacyTaxCalculatorStep<br/>(ISS + Retenções Federais)"]
    S5["RtcTaxCalculatorStep<br/>(Calculadora Oficial IBS/CBS)"]
    S6["FiscalValidatorStep<br/>(Regras bloqueantes + deduções)"]
    S1 --> S2 --> S3 --> S4 --> S5 --> S6
  end

  subgraph F2["2. Snapshot + DpsBuilder"]
    SNAP["Snapshot Fiscal Imutável<br/>(salvo antes de emitir)"]
    DPS["DpsBuilder + Validação XSD<br/>(rtc-v1.01 ou nt009-r1)"]
    SNAP --> DPS
  end

  subgraph F3["3. Emissão + Reconciliação Pós-Autorização"]
    EMIT["OpenNfseProvider<br/>(Write-Ahead Sign → Replay)"]
    REC["FiscalReconciliationService<br/>(Snapshot vs XML Autorizado<br/>tolerância R$ 0,01)"]
    EMIT --> REC
  end

  F1 --> F2 --> F3
```

### Destaques Arquiteturais Importantes
1. **Mesmo pipeline serve Preview e Emissão:** `POST /v1/invoices/calculate` executa exatamente o mesmo `FiscalEngine` sem persistir nada (sem invoice, sem DPS, sem S3, sem chamada à Sefin). Falhas fiscais retornam HTTP `200` com status `blocked` e `pendingFields` listando exatamente o que falta no cadastro.
2. **Perfis fiscais com vigência temporal:** `company_fiscal_profile` e `company_service_tax_profile` são resolvidos pela **data de competência** da nota — essencial em trocas de regime (ex.: desenquadramento MEI → Simples ou Simples → Lucro Presumido no meio do ano) e na entrada gradual de IBS/CBS (2026 → 2027 → 2029 → 2033).
3. **Snapshot Fiscal Imutável + Reconciliação Pós-Autorização (`fiscal-reconciliation.service.ts`):**
   - Antes de transmitir, salva o cálculo local num snapshot imutável (`invoice_fiscal_snapshots`).
   - Depois que a Sefin autoriza e devolve o XML oficial, um job assíncrono (`nfse-fiscal-reconcile`) compara **ISS (base e valor), CBS, IBS UF, IBS Município, IBS total e base IBS/CBS** contra o snapshot local com tolerância de **R\$ 0,01**.
   - Se divergir, **não altera a nota**; grava a divergência em tabela própria, incrementa métrica OpenTelemetry e dispara webhook `nfse.invoice.fiscal_discrepancy` para investigação humana.

---

## 2. Integração com a Calculadora RTC Oficial da Receita Federal (MIT)

Um dos maiores achados deste estudo está em `deploy/Dockerfile.rtc` e `api/src/modules/invoice/infra/fiscal/rtc/`:

- A Receita Federal mantém o repositório oficial de código aberto (**licença MIT**):
  `https://github.com/ReceitaFederal/calculadora-rtc-regime-regular`
- Trata-se de uma aplicação Spring Boot (Java 25 na 1.7.x / Java 21 na 1.6.x) com banco **SQLite embarcado**, que roda **100% offline** em container privado na porta `8080` (`--spring.profiles.active=offline`).
- **Desempenho real medido pelo Corvo:** partida lenta (~4 min, ~714 MiB RAM — `start_period: 420s`, `mem_limit: 1536m`), porém cálculos rápidos em **25–440 ms** por chamada!
- **Fluxo de cálculo (`http-rtc-calculator.adapter.ts`):**
  1. `GET /calculadora/dados-abertos/versao` (cacheado 60s; publica gauge `corvo.rtc.version_info` e alerta se divergir de `RTC_EXPECTED_VERSION`).
  2. `POST .../nfse/base-calculo` (determina a base de cálculo IBS/CBS).
  3. `POST .../regime-geral` (retorna alíquotas/valores de IBS UF, IBS Mun, CBS, reduções e validações de NBS/CST/cClassTrib/cIndOp).
- **Proteções implementadas:** `CircuitBreaker` próprio (4xx fiscal conta como serviço saudável; 5xx/429/timeout abre o circuito), rejeição explícita de respostas com `calculoSimulado: true` (nunca estima alíquota!) e política explícita `FISCAL_IBSCBS_UNAVAILABLE_MODE` (`block` padrão vs `warn` restrito até 31/12/2026 sem calculadora).
- **Alerta regulatório precioso descoberto nos docs do Corvo (`docs/fiscal/limitations.md` & `fiscal-dates.json`):**
  - A versão **RTC `1.7.3/V0074` tem um bug conhecido** ([issue #28 da Receita](https://github.com/ReceitaFederal/calculadora-rtc-regime-regular/issues/28)) aplicando alíquotas de 2027 a partir de 01/11/2026 — por isso o Corvo fixa a build no commit exato da tag **`1.7.2/V0073`** (`39363aa84103c6d58f7e8e76acb2f592691ec382`).
  - Para **competências ≥ 2027-01-01**, a RTC `1.7.2` ainda não possui alíquotas nominais definitivas (aguarda fixação pelo Senado), respondendo `422` → `TAX_RATE_NOT_FOUND`.
  - A Receita também publicou `calculadora-rtc-simples-nacional` (`1.0.2`), ainda não adotada pois depende das alíquotas efetivas do PGDAS-D (release 16 ainda indisponível).

---

## 3. Como o Corvo Usa a `open-nfse` (9 Lições Diretas para o Facila!)

Tanto o **Corvo** quanto o **Facila** usam a biblioteca **`open-nfse`** (criada por Felipe Souza, `fm-s/open-nfse`, MIT). O Corvo usa um fork próprio (`corvo-technology/open-nfse`) fixado para a NT 009 r1, enquanto **o Facila já está na versão oficial mais recente `open-nfse@0.12.0-rc.2`**, que já incorporou nativamente o layout `nt009` e corrigiu o `tpAmb` no cancelamento!

Contudo, a forma como o `OpenNfseProvider` do Corvo (`api/src/infra/external/nfse/open-nfse.provider.ts`) opera a `open-nfse` traz **lições operacionais vitais que hoje faltam no Facila**:

| # | Padrão no `OpenNfseProvider` do Corvo | Situação Atual no Facila | Impacto |
|---|---|---|---|
| **1** | **Assinatura Write-Ahead antes da transmissão:** chama `emitirDpsPronta(dps, { dryRun: true })` (assina sem enviar), salva o `PendingEvent` (com `idDps` e `xmlAssinado`) no banco e **só então** chama `replayPendingEvents(store)`. | Chama `emitirDpsPronta()` direto sem `dryRun` e sem salvar `PendingEvent` antes do POST. | **Crítico:** garante retomada idempotente após crash/timeout com o mesmo XML assinado. |
| **2** | **Consulta prévia anti-duplicidade (`fetchDpsStatus`):** antes de reenviar qualquer `pending_emission`, consulta `GET /dps/{idDps}`. Se a Sefin já autorizou, busca o XML via `fetchByChave` e encerra sem reenviar! | Não chama `fetchDpsStatus` nem `fetchByChave`. Pós-timeout marca `rejected` e limpa `activeServiceInvoiceId`, permitindo emitir **segunda nota duplicada**! | **Crítico (evita prejuízo fiscal direto).** |
| **3** | **Workaround do bug `E2400` na consulta de DPS:** Sefin Produção Restrita 1.6.0 rejeita `GET /dps/DPS...` (`400 E2400: O ID da DPS deve conter 42 números`) exigindo apenas os 42 dígitos, enquanto produção pode aceitar com prefixo `DPS`. O Corvo detecta `E2400`, tenta sem prefixo e memoriza por ambiente! | Não implementado (pois não consulta DPS). | Alto ao implementar reconciliação. |
| **4** | **Deduplicação de validação XSD (`wasDpsXmlValidated`):** se o `DpsBuilder` já validou o XML exato contra o XSD, passa `{ skipValidation: true }` para `open-nfse`, evitando rodar `xmllint-wasm` duas vezes na mesma nota. | Valida dentro do `open-nfse` a cada chamada. | Médio (CPU/latência). |
| **5** | **`ParsedCertificateCache` (PEM em memória com chave por hash):** evita abrir o `.pfx` repetidamente. | Facila já tem cache por `issuerId` + `uploadedAt` em `certificate-provider.ts` (muito bom!). | Já coberto (apenas adicionar limite LRU se rodar long-lived). |
| **6** | **Validação de ambiente retornado (`warnOnForeignEnvironment`):** confere se `status.tipoAmbiente` e `note.tipoAmbiente` batem com o ambiente pedido. | Não confere. | Médio (segurança de ambiente). |
| **7** | **Mapeamento amigável de rejeições Sefin (`rejection-guidance.ts` + `rejection-reason-text.ts`):** traduz códigos `E0014`, `E0120`, `E0015`, `E0174`, `E0175`, `E0245`, `E0314`, `E0591`, etc. em instruções acionáveis em português para o usuário final. | `format-receita-rejection.ts` apenas concatena `[codigo] descricao — complemento` crus da Receita (exceto tratamento especial para `E0120` → retry sem IM → `E0116`, que é excelente!). | Alto (UX e redução de suporte). |
| **8** | **Consulta de adesão do município (`consultarConvenio`)** salva e exibida proativamente no cadastro da empresa. | Facila já chama `consultarConvenio` dinamicamente na emissão para Não Optante (regra `E0617`/`E0619`), mas não exibe o status de adesão no cadastro do emissor! | Médio (UX no onboarding de emissores). |
| **9** | **Tratamento de Comércio Exterior (`serv/comExt`, erro `E0330`):** aceita `foreignTrade` no layout `v1.01` (`vServMoeda`, `nDI`, `nRE`) e `nt009` (`vFatura`, `nDUIMP`, `nDUE`, `nFatura`, `nContCambio`). | Não suporta tomador no exterior / `comExt`. | Baixo/Médio (dependendo se clientes do Facila exportam serviços). |

---

## 4. Governança da NT 009/2026 e Calendário Regulatório (`fiscal-dates.json`)

Uma prática de gestão de risco brilhante do Corvo é manter **datas fiscais regulatórias versionadas em código** (`docs/fiscal/fiscal-dates.json`) monitoradas por um workflow de CI (`scripts/check-fiscal-dates.sh`) que abre issues automaticamente **30 dias e 7 dias antes** de cada marco!

### Principais Marcos Mapeados (úteis diretamente para o Facila!)

| Data | Marco Regulatório | Impacto no Facila |
|---|---|---|
| **01/12/2026** | Produção Restrita da Sefin passou a rejeitar `rtc-v1.01` (`E1235`), exigindo `nt009` | **Já tratado no Facila!** (`layout.ts` força `nt009` em `homologacao`). |
| **07/12/2026** | Proposta oficial de entrada da **NT 009 (releases 1–3)** em produção (layout antigo NT 004 continua aceito sem data de fim; XSD final de produção a acompanhar) | Facila já tem toggle `NFSE_PRODUCTION_LAYOUT=nt009` sem deploy! Recomenda-se validar o XSD oficial de produção antes de virar. |
| **14/12/2026** | NT 2026.005 (NF-e/NFC-e do Simples: `tpRegimeIBSCBS`, `cAtivSN`, `gTribSN`) — a confirmar | Relevante ao construir o módulo NF-e no Facila. |
| **15/12/2026** | Prazo do Senado para fixar alíquota CBS de 2027 — a confirmar | Desbloqueia cálculo RTC para 2027+. |
| **24/12/2026** | NT 009 **release 4 (Simples Nacional)** em produção (`regApIBSCBSSN`, `cAtvSN`, `gTribSN`) | Acompanhar atualização da `open-nfse`. |
| **31/12/2026** | Fim da tolerância oficial da CGNFS-e para NFS-e sem destaque de IBS/CBS | Revisar política de obrigatoriedade IBS/CBS para Regime Regular em 2027. |
| **01/01/2027** | **Ato Conjunto RFB/CGIBS nº 7/2026**: IBS/CBS obrigatório no Regime Regular e alíneas "d" a "h" do Simples | Impacto direto em clientes Lucro Presumido/Real do Facila! |
| **01/03/2027** | Ato Conjunto nº 7/2026: demais hipóteses do Simples e categorias específicas (1.03, 1.05, 1.09, 16.01, plataformas digitais) | Impacto em clientes Simples e serviços de tecnologia/plataformas. |
| **Trimestral** | Atualização da cadeia de certificados **ICP-Brasil** (ITI) para mTLS com SEFAZ | Obrigatório ao operar NF-e direta na SEFAZ. |

---

## 5. `PortalSync` (Distribuição DF-e via ADN/NSU) e Controle de Teto MEI

Dois recursos de produto muito inteligentes no Corvo que agregam valor real ao ERP:

### 5.1 `PortalSync` (`modules/portal-sync/application/portal-sync.service.ts`)
- Consome periodicamente `client.fetchByNsu({ ultimoNsu })` do ADN (Ambiente de Dados Nacional) usando o certificado A1 da empresa.
- **Para que serve?**
  1. Detecta **cancelamentos ou substituições feitos diretamente no Portal Nacional do Governo** (ou pelo contador fora do ERP), atualizando automaticamente o status da nota no sistema!
  2. Descobre **NFS-es emitidas fora do ERP** (no portal do governo ou outro sistema) para consolidação fiscal e controle de faturamento!
- **Engenharia de polling exemplar:**
  - *Store-before-cursor-advance:* salva todos os documentos da página no banco antes de avançar `last_nsu`.
  - Jitter determinístico inicial por hash do `companyId` (`firstRunDelayMs`) para evitar *thundering herd*.
  - *Adaptive idle backoff:* empresas sem movimento passam de 1h → 3h (após 3 rodadas vazias) → 6h (após 12 rodadas vazias).
  - Primeira rodada é marcada `silent: true` (importa histórico sem disparar webhooks/alertas retroativos).

### 5.2 Monitor de Teto Anual do MEI (`modules/mei-limit/`)
- Calcula o teto de **R\$ 81.000/ano** (ou proporcional de R\$ 6.750/mês no ano de abertura usando `openingDate` puxada do CNPJ) e a faixa de tolerância de **+20% (R\$ 97.200)**.
- Soma 3 origens: **(A)** notas emitidas no sistema (NFS-e + NF-e + NFC-e autorizadas e não canceladas) + **(B)** NFS-es externas vindas do `PortalSync` + **(C)** faturamento manual informado pelo usuário.
- Exibe barra de progresso no painel, retorna avisos não-bloqueantes (`MEI_LIMIT_EXCEEDED`, `MEI_LIMIT_TOLERANCE_EXCEEDED`) na prévia/emissão e envia e-mails automáticos aos admins ao atingir **80%** e **100%** (uma vez por ano/empresa).

---

## 6. Limitações do Corvo na NFS-e (Onde o Facila Já Está à Frente!)

A leitura honesta de `docs/fiscal/limitations.md` e `docs/fiscal/mvp-mei-simples-pendencias.md` revela limitações importantes do Corvo no domínio NFS-e:

1. **Apenas Padrão Nacional (Sefin):** não emite em municípios com provedor próprio/legado. *(No Facila já há infraestrutura ISSNet SOAP para consulta cadastral em Cuiabá e base extensível).*
2. **`regApTribSN` hardcoded em `1`:** não suporta ME/EPP que ultrapassou o sublimite do Simples Nacional (`2` ou `3`). *(O Facila já modela `regApTribSn` `1`, `2` e `3` no emissor!).*
3. **Sem `diferimento` (`gDif`), `tpEnteGov`, `tpOper`, `indFinal` e `cCredPres` na DPS:** o Corvo bloqueia ou omite esses campos (`TAX_CALCULATION_UNSUPPORTED`). *(O Facila já os modela em `issuer_service_profiles` e monta em `buildIbsCbsFromProfileNt009`!).*
4. **Sem `tribISSQN` 2 (Imunidade), 3 (Exportação) ou 4 (Não Incidência) configuráveis:** `dps-builder.ts` fixa `OperacaoTributavel` (exceto eventos NT 009 `99.02–99.04`). *(O Facila já trata `tribISSQN` 1/2/3/4 e regra E0580!).*
5. **Foco principal em MEI/Simples:** retenções federais complexas (IRRF com mínimo R\$ 10, CSRF 4,65% consolidada NT 007, INSS 11%, débito próprio PIS/COFINS cumulativo/não cumulativo e overrides por contrato) estão muito mais maduras no `calculateEmissionTaxes` do Facila!
6. **Bug admitido no mapper de desconto:** `docs/fiscal/limitations.md:95-100` registra que o mapper de persistência legado do Corvo pode perder `discount` ao recarregar a nota no worker.
