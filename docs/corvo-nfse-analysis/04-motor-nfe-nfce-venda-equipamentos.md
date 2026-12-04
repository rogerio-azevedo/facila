# 04 — Auditoria Cirúrgica do Motor NF-e (Modelo 55) e NFC-e (Modelo 65) — Foco em Venda de Equipamentos

Este é o módulo que mais chamou atenção pela possibilidade de habilitar **emissão de nota fiscal de venda de equipamentos (NF-e modelo 55)** no Facila. Analisamos **linha por linha** as camadas `modules/fiscal-core`, `modules/nfe`, `modules/nfce` e `infra/external/nfe/sefaz` do `corvo-nfse`.

---

## 1. Arquitetura Multi-Documento (`fiscal-core`)

Em vez de duplicar infraestrutura entre NFS-e, NF-e e NFC-e, o Corvo criou uma camada hexagonal `fiscal-core` com **Ports & Adapters por capacidade** (`modules/fiscal-core/domain/ports/gateway.port.ts`):

```ts
FiscalDocumentGateway<D> {
  type: 'nfse' | 'nfe' | 'nfce';
  issuer: IssueCapability<D>;
  consult: ConsultCapability;
  cancel?: CancelCapability;
  correct?: CorrectCapability;      // presente na NF-e, ausente na NFC-e e NFS-e
  inutilize?: InutilizeCapability;  // presente em NF-e e NFC-e, ausente na NFS-e
  serviceStatus?: ServiceStatusCapability;
}
```

- **Roteamento unificado:** a mesma API `/v1/invoices` aceita `type: "nfse" | "nfe" | "nfce"`; operações não suportadas por um tipo retornam `422 INVOICE_OPERATION_NOT_SUPPORTED`.
- **Suíte de contrato (`gateway-contract.suite.ts`):** testa qualquer implementação de gateway (real ou fake) contra as mesmas invariantes.
- **Pacote do Contador extensível (`PackageContributorRegistry`):** `NfePackageContributor` pluga automaticamente no ZIP mensal do contador as pastas `nfe/{serie}-{numero}/` e `nfce/{serie}-{numero}/` com `nfeProc.xml`, `danfe.pdf`/`danfce.pdf`, `events/{tpEvento}-{nSeq}.xml` e `nfe-resumo.csv`!

---

## 2. Camada SEFAZ do Zero (Sem Gateway Pago!)

O Corvo implementou toda a comunicação direta com as SEFAZs brasileiras em **TypeScript puro usando apenas bibliotecas MIT/BSD**. Cada peça foi construída com extrema atenção aos detalhes do MOC (Manual de Orientação do Contribuinte):

### 2.1 Transporte SOAP 1.2 + mTLS (`infra/external/nfe/sefaz/soap-client.ts`)
- **Envelope SOAP 1.2:** `application/soap+xml; charset=utf-8; action="<soapAction>"`, wrapper `<nfeDadosMsg xmlns="<wsdlNamespace>">...</nfeDadosMsg>`.
- **DESCOBERTA CRÍTICA DE PRODUÇÃO (`sefazAgentOptions`):**
  > O `undici` 8 negocia **HTTP/2 por padrão**, e os Web Services da SEFAZ **quebram com `ERR_HTTP2_STREAM_ERROR`** em produção! O Corvo força explicitamente **`allowH2: false`** e **`ALPNProtocols: ['http/1.1']`**.
- **Validação TLS rigorosa com cadeia ICP-Brasil:** usa `SEFAZ_TRUST_ROOTS = [...rootCertificates, ICP_BRASIL_CA]` (bundle oficial de 186 certificados do ITI em `certs/icp-brasil-chain.pem`, atualizado trimestralmente via `scripts/update-icp-brasil-chain.sh`), mantendo **`rejectUnauthorized: true`**. Nunca desliga verificação TLS!
- **Cache LRU de agentes mTLS:** mantém até 50 `undici.Agent` em cache indexados por `(cnpj, notAfter, sha256Prefix(certPem))` para reusar conexões TLS keep-alive.
- **Classificação cirúrgica de falhas de transporte:**
  - `unavailable` (`tenantFault: true`): SEFAZ recusou o certificado cliente (`ERR_SSL_SSLV3_ALERT_BAD_CERTIFICATE`, `CERTIFICATE_EXPIRED`, `CERTIFICATE_REVOKED`) ou HTTP `4xx` → **problema da empresa, NÃO abre circuit breaker da SEFAZ**.
  - `unavailable` (`tenantFault: false`): `ECONNREFUSED`, `ENOTFOUND`, `UND_ERR_CONNECT_TIMEOUT` → nenhum byte chegou à SEFAZ → seguro para retry posterior (ou failover para SVC).
  - `uncertain` (`timeout` / `network` / `http-5xx`): a requisição **pode ter chegado na SEFAZ** → **PROIBIDO reenviar com novo número**; obrigatório reconciliar via `NFeConsultaProtocolo4` pela chave de acesso!

### 2.2 Cobertura das 12 Autoridades SEFAZ + Contingência SVC + `CadConsultaCadastro4`
- **NF-e (Modelo 55 — `endpoints.ts`):** tabela completa cobrindo **todas as 27 UFs** em homologação e produção através das **12 autoridades**:
  - **10 SEFAZs próprias:** `AM`, `BA`, `GO`, `MG`, `MS`, `MT`, `PE`, `PR`, `RS`, `SP`.
  - **SVAN:** `MA`.
  - **SVRS:** `AC`, `AL`, `AP`, `CE`, `DF`, `ES`, `PA`, `PB`, `PI`, `RJ`, `RN`, `RO`, `RR`, `SC`, `SE`, `TO`.
  - **6 serviços por autoridade:** `NFeStatusServico4`, `NFeAutorizacao4`, `NFeRetAutorizacao4`, `NFeConsultaProtocolo4`, `NFeInutilizacao4`, `NFeRecepcaoEvento4`.
- **Contingência SVC-AN (`tpEmis = 6`) e SVC-RS (`tpEmis = 7`) (`nfe-svc-switch.service.ts`):**
  - Monitor roda a cada minuto por UF/ambiente. Se a SEFAZ de origem está `authority_down` (enquanto a rede geral do governo responde!) e a SVC da UF está operacional, ativa modo SVC automaticamente (`nfe_contingency_states`), avisa por webhook (`nfe.contingency.entered`) e e-mail.
  - **Regra de ouro anti-duplicidade na SVC:** apenas notas que **nunca foram transmitidas** (`transmitted_at IS NULL`) recebem nova chave com `tpEmis 6/7` + `dhCont` + `xJust` (a chave anterior vai para `nfe_document_history`). Notas já transmitidas (`transmitted_at IS NOT NULL`) **jamais trocam de chave** e aguardam reconciliação na SEFAZ de origem!
  - O roteamento de consulta/cancelamento/CC-e lê o **dígito 35 da chave de acesso** (`endpointTpEmis`) para mandar para a SVC quando `tpEmis` for `6` ou `7`.
- **Consulta Cadastro Estadual (`cadastro.ts` — `CadConsultaCadastro4`, layout `consCad 2.00`):**
  - Consulta na SEFAZ de produção (mesmo para empresas em teste, pois a homologação valida contra o cadastro de produção!) se o CNPJ tem Inscrição Estadual ativa (`cSit = 1`) e se está credenciado a emitir NF-e (`indCredNFe` `1..3`).
  - Disponível em `BA`, `GO`, `MG`, `MS`, `MT`, `PE`, `PR`, `RS`, `SP` e `SVRS` (cache de 1 min; 10 min após cStat `656` — consumo indevido).
  - Preenche/sugere automaticamente a IE no cadastro da empresa e alerta antes de emitir!
- **NFC-e (Modelo 65 — `ENDPOINTS_65`):** atualmente apenas **SP** cadastrado; QR Code **v3** (NT 2025.001, **sem CSC** no modo online: `<base>?p=<chave>|3|<tpAmb>`), contingência **offline (`tpEmis = 9`)** automática quando a SEFAZ cai (assinatura RSA do QR Code offline em `qr-signer.ts`), sem carta de correção e prazo de cancelamento de 30 min.

### 2.3 Assinatura Digital XMLDSig (`xml-signer.ts`) e Validação XSD (`schema-validator.ts`)
- **Assinatura Enveloped (`xml-crypto`):**
  - Algoritmos fixados pelo XSD oficial `xmldsig-core-schema_v1.01.xsd`:
    - Canonicalização: `REC-xml-c14n-20010315` (C14N 1.0 inclusivo)
    - Assinatura: `xmldsig#rsa-sha1`
    - Digest: `xmldsig#sha1`
    - Transforms: `enveloped-signature` + `c14n`
  - Assina `#NFe{chave}` (anexando `<Signature>` ao final de `<NFe>`), `#ID...` em `<evento>` e `<inutNFe>`.
  - **`withStructuralSignature`:** engenhoso helper que anexa uma `<Signature>` sintética (zeros em base64) apenas para rodar **validação XSD no dry-run (`POST /v1/invoices/validate`) sem precisar de certificado A1 ou chave privada**!
- **Validação XSD (`xmllint-wasm`):**
  - 25 arquivos XSD oficiais do pacote **`PL_010h_v1.03`** (13/11/2026) lidos do disco uma única vez e mantidos em memória (`Map<string, string>`).
  - Valida em milissegundos: `nfe`, `nfeProc`, `enviNFe`, `consStatServ`, `consSitNFe`, `envEvento`, `envCCe`, `inutNFe`.
  - Aplica `redactSchemaMessage` para impedir que CPFs/nomes/endereços vazem nas mensagens de erro XSD.

### 2.4 Chave de Acesso 44 Dígitos (`access-key.ts`)
- Estrutura oficial: `cUF(2) + AAMM(4) + CNPJ(14) + mod(2) + serie(3) + nNF(9) + tpEmis(1) + cNF(8) + cDV(1)`.
- `AAMM` extraído diretamente do texto de `dhEmi` no **fuso horário local da UF emissora** (nunca de UTC — evita virada errada de mês às 21h–23h59 BRT!).
- `cNF` gerado por CSPRNG (`crypto.randomInt`), garantindo `cNF !== nNF` e bloqueando sequências triviais (`00000000`, `11111111`, `01234567`, etc.) rejeitadas pela SEFAZ.
- **Pronto para CNPJ alfanumérico (NT 2026.004):** DV módulo 11 (pesos 2..9) usa `charCodeAt(i) - 48` (dígitos `0..9` valem `0..9`, letras `A..Z` valem `17..42`).

---

## 3. Pipeline de Emissão, Eventos, IBPT e DANFE

### 3.1 Máquina de Estados Completa (`nfe-status.ts`)

```mermaid
stateDiagram-v2
  [*] --> queued
  queued --> processing: reserva nº + cNF + chave + XML assinado (write-ahead)
  processing --> authorized: cStat 100 / 150 (grava nfeProc)
  processing --> rejected: rejeição SEFAZ (ex: 778 NCM inválido)
  processing --> denied: uso denegado (110, 301, 302, 303)
  processing --> retry_pending: SEFAZ indisponível (sem envio / disjuntor aberto)
  processing --> reconciliation_required: timeout / 5xx / worker morto pós-envio
  processing --> contingency_pending: NFC-e offline (tpEmis 9)
  retry_pending --> processing: reenvia MESMO XML (ou troca p/ SVC se nunca enviado)
  contingency_pending --> processing: transmite NFC-e offline
  reconciliation_required --> authorized: NFeConsultaProtocolo4 confirma
  reconciliation_required --> rejected: não consta na SEFAZ (217)
  reconciliation_required --> denied
  reconciliation_required --> manual_review: 5 tentativas inconclusivas
  manual_review --> reconciliation_required
  manual_review --> authorized
  manual_review --> rejected
  rejected --> queued: corrigir e reenviar (MESMO número!)
  rejected --> discarded: desistir → aparece em "Números pulados" p/ Inutilização
  authorized --> cancelling: evento 110111
  cancelling --> cancelled: cStat 135 / 155
  cancelling --> authorized: cancelamento recusado
  denied --> [*]
  cancelled --> [*]
  discarded --> [*]
```

### 3.2 Fluxo de Autorização, Eventos e Controle de Numeração
1. **Autorização (`NfeGateway.issue`):** envia lote unitário síncrono (`<indSinc>1</indSinc>`). Se a SEFAZ responder assíncrono (`103` ou `105` com `nRec`), faz polling automático em `NFeRetAutorizacao4` até 3 tentativas respeitando `tMed` (teto 5s/tentativa). Ao autorizar (`100`/`150`), monta e persiste o **`<nfeProc versao="4.00">` oficial** (`<NFe>...</NFe><protNFe>...</protNFe>`).
2. **Reenvio corrigido com o MESMO número (`PUT /v1/invoices/{id}`):** se a nota for rejeitada (ex.: `778 NCM inexistente`), o cliente corrige e reenvia **mantendo o mesmo `nNF` e gerando um novo `cNF`** — evitando buracos desnecessários de numeração!
3. **Descarte + Detecção de Buracos + Inutilização (`NFeInutilizacao4`):** se desistir de uma nota rejeitada (`discard`), a query `typeorm-nfe-number-gaps.query.ts` detecta automaticamente todas as lacunas na sequência por `(empresa, série)` e exibe na tela `/app/nfe/number-gaps` com botão **"Inutilizar faixa"** (limites de segurança: máximo 1.000 números por pedido e máximo 1.000 à frente do último número; trata `563` e `206` como já inutilizado; guarda `<ProcInutNFe>`).
4. **Cancelamento (`110111`) e Carta de Correção CC-e (`110110`):**
   - Cancelamento (`nSeq = 1`, justificativa 15–255 chars, vincula `nProt` da autorização, guarda `<procEventoNFe>`). Trata `573`/`218` (já cancelado) consultando a SEFAZ em vez de regredir status!
   - CC-e (`nSeq` incremental de 1 até 20 por NF-e, texto 15–1000 chars, `<xCondUso>` literal do Convênio S/N de 1970 exigido pelo `e110110_v1.00.xsd`, guarda `<procEventoNFe>`).
5. **Tributos Aproximados via Tabela IBPT (`ibpt-table.ts` + `scripts/update-ibpt.mjs`):**
   - Arquivos compactados por UF (`ibpt-<UF>.json.gz`), carregados sob demanda em memória (`Map` por NCM 8 dígitos, `tipo === '0'`).
   - Diferencia origem nacional vs importada (`isImportedOrigin`) para aplicar `nacionalFederal` ou `importadosFederal` + `estadual` + `municipal` com `Decimal` (`ROUND_HALF_UP`).
   - Gera `vTotTrib` por item, `ICMSTot/vTotTrib` no total e o texto legal *"Val Aprox Tributos R$ X (Y%) Fonte: IBPT"* em `infAdic` / DANFE (Lei 12.741/2012). Se a tabela estiver ausente/vencida ou NCM não encontrado, emite com **warning** e **nunca chuta alíquota**.
6. **DANFE A4 e DANFCE 80mm/A4 (`danfe-renderer.ts`, `danfce-renderer.ts`, `code128c.ts`):**
   - Implementados 100% em `pdfkit` puro (mesma lib que o Facila já usa no `danfse-generator.ts`!), incluindo **gerador nativo de código de barras Code 128C** (zero dependência externa para barcode!), canhoto destacável, quebra automática de páginas repetindo cabeçalho da tabela de itens, paginação `"Folha n/N"` via `bufferPages: true`, aviso de contingência SVC e marcas d'água `SEM VALOR FISCAL` / `CANCELADA`.

---

## 4. REALIDADE CRÍTICA: O que o Corvo NÃO Cobre para Venda de Equipamentos no Facila

Embora a engenharia da base SEFAZ do Corvo seja brilhante, **uma leitura honesta do código revela 7 lacunas eliminatórias** para venda real de equipamentos num ERP como o Facila:

| # | Lacuna Real no Código do Corvo | Evidência no Código | Por que bloqueia o Facila na Venda de Equipamentos |
|---|---|---|---|
| **1** | **ZERO homologação real contra SEFAZ até hoje** | `docs/fiscal/nfe-spike.md:3`: *"Resultado do spike: PENDENTE da execução do dono... Nada foi enviado à SEFAZ"* | Assinatura C14N/SHA-1, cadeia ICP-Brasil, URLs das 12 SEFAZs, `PISOutr`/`COFINSOutr` CST 49 e eventos ainda só foram testados com `MockAgent` (sem rede). |
| **2** | **Apenas Simples Nacional e MEI (`CRT 1` e `4`) — ZERO Lucro Presumido / Lucro Real (`CRT 3`)** | `phase1-scope.validator.ts:16`, `company-nfe-settings.orm-entity.ts:21`: `@Check("crt" IN (1, 4))`, `det.group.ts:52-99`, `total.group.ts:15-31` (ICMS/IPI/PIS/COFINS todos zerados!) | O regime padrão de `issuers` no Facila é **`lucro_presumido`** (além de `lucro_real`, `simples_nacional` e `mei`). Empresas CRT 3 que vendem equipamentos precisam de **ICMS próprio (`CST 00/20/40/41/60`)**, **ICMS-ST (`CST 10/60/70`)**, **DIFAL interestadual (`ICMSUFDest`, EC 87/2015)**, **IPI** e **PIS/COFINS** próprios! |
| **3** | **Transporte/Frete hardcoded como "Sem Frete" (`modFrete = 9`)** | `transp.group.ts:4-5`: `return { modFrete: 9 };` | Venda de equipamentos físicos enviados por Correios, transportadora ou frota própria exige `modFrete` (`0`=CIF, `1`=FOB, `2`=Terceiros, `3`/`4`=Próprio), dados da **transportadora (`transporta`)** e **volumes/pesos (`vol`: `qVol`, `esp`, `pesoL`, `pesoB`)** para não ter carga apreendida em barreira fiscal! |
| **4** | **Apenas NF-e Normal (`finNFe = 1`) — sem Devolução, Garantia, Comodato ou Remessa** | `phase1-scope.validator.ts:10`: `if (draft.finNfe !== 1)` | Quem vende/instala equipamentos obrigatoriamente precisa emitir **Devolução (`finNFe = 4` + `<NFref>` da chave original)**, **Remessa em Comodato/Locação (CFOP 5908/6908)**, **Remessa para Conserto/Garantia (5915/6915)** e **Demonstração (5912)**! |
| **5** | **Sem grupo de Cobrança / Fatura / Duplicatas (`cobr`: `fat` + `dup`)** | Ausente em `nfe-xml-builder.ts:167-179` | Vendas B2B de equipamentos frequentemente são faturadas a prazo/parceladas (30/60/90 dias) com boletos vinculados. O Facila já tem `accounts_receivable` e Banco Inter — emitir `<cobr><fat><dup>` sincronizado com as parcelas é obrigatório no mercado B2B. |
| **6** | **Sem Informações Adicionais por Item (`det/infAdProd`) e sem Catálogo/Estoque** | Ausente em `det.group.ts`; `products` no Corvo é só um "favorito" simples (`service-favorites` com `kind: "product"`) | Equipamentos eletrônicos/IoT/hardware precisam de **Número de Série, IMEI, Mac Address, Lote ou Garantia** em `infAdProd` no XML e no DANFE, além de cadastro estruturado de produtos (SKU, NCM, CEST, peso, custo, controle de estoque/serial). |
| **7** | **IBS/CBS na NF-e (NT 2025.002 / NT 2026.005) não implementado** | `ibs-cbs.group.ts:8-32`: `NFE_IBS_CBS_REQUIRED_FROM = null` (lança `NfeIbsCbsNotSupportedError` se ativado) | A NT 2026.005 (Simples na NF-e) e o cronograma da Reforma Tributária 2027 exigirão evolução planejada do grupo `IBSCBS` nos itens e totais da NF-e. |

### Conclusão Técnica sobre o Módulo NF-e do Corvo
O módulo NF-e do Corvo **prova de forma irrefutável** que é viável, limpo e econômico emitir NF-e 4.00 diretamente na SEFAZ em TypeScript/Node.js usando apenas bibliotecas MIT (`undici` HTTP/1.1, `xml-crypto`, `xmllint-wasm`, `fast-xml-builder`, `fast-xml-parser`, `pdfkit`, `decimal.js`) + os XSDs oficiais `PL_010h_v1.03` + cadeia ITI ICP-Brasil + tabela IBPT — **sem pagar pedágio por nota a gateways fiscais**.

Ao mesmo tempo, pelas 7 lacunas acima + licença `AGPL-3.0-only`, **o caminho certo para o Facila é construir seu próprio motor NF-e modular (clean-room)** já nascendo integrado ao ERP (Produtos/Equipamentos → Pedidos de Venda → NF-e com Transporte + Duplicatas + Serial/IMEI + Simples & Presumido/Real → Contas a Receber + Boleto Inter + Portal 2ª Via + Pacote do Contador). O blueprint completo está no [Documento 06](./06-arquitetura-nfe-venda-equipamentos-facila.md).
