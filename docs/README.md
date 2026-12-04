# Documentação Técnica & Arquitetural — Facila ERP

Esta pasta concentra análises técnicas aprofundadas, estudos comparativos, blueprints arquiteturais e planos de evolução do **Facila ERP**.

---

## Estudo Profundo: `corvo-technology/corvo-nfse` vs Facila ERP

Análise exaustiva do repositório [`corvo-technology/corvo-nfse`](https://github.com/corvo-technology/corvo-nfse) comparada diretamente com o código real do Facila ERP, com foco em:
1. **Melhorias concretas** de segurança, confiabilidade, arquitetura e experiência fiscal no Facila;
2. **Viabilidade jurídica (licença AGPL-3.0-only)** e decisão de build vs self-host vs gateway;
3. **Blueprint completo para emissão de NF-e (Modelo 55) na venda de equipamentos** integrado ao ecossistema financeiro/comercial do Facila.

### Índice dos Documentos

| # | Documento | Escopo e Principais Entregas |
|---|---|---|
| **01** | [01-visao-geral-e-licenca.md](./corvo-nfse-analysis/01-visao-geral-e-licenca.md) | Raio-X completo do `corvo-nfse` (escala, stack, 28 módulos, 113 operações OpenAPI, SDKs, MCP), **análise jurídica crítica da licença `AGPL-3.0-only`** e matriz decisória (Self-host vs Clean-Room vs Híbrido vs Gateway Pago). |
| **02** | [02-arquitetura-e-engenharia-corvo.md](./corvo-nfse-analysis/02-arquitetura-e-engenharia-corvo.md) | Mergulho na engenharia do Corvo: API vs Worker, Transactional Outbox, advisory locks, máquinas de estado, **PostgreSQL RLS compatível com PgBouncer/Neon**, Envelope Encryption, `CertificateParserService`, resiliência de rede (`FiscalPortalBreaker`, `GovRateLimiter`, `PortalReachability`, `gov-proxy`), observabilidade e testes. |
| **03** | [03-motor-fiscal-nfse-rtc-e-nt009.md](./corvo-nfse-analysis/03-motor-fiscal-nfse-rtc-e-nt009.md) | Auditoria do motor NFS-e (`FiscalEngine`), integração com a **Calculadora RTC oficial da Receita Federal (MIT)**, NT 009/2026 e cronograma regulatório (`fiscal-dates.json`), fluxo write-ahead com `open-nfse`, reconciliação fiscal, `PortalSync` (ADN/NSU), teto MEI e comércio exterior. |
| **04** | [04-motor-nfe-nfce-venda-equipamentos.md](./corvo-nfse-analysis/04-motor-nfe-nfce-venda-equipamentos.md) | Auditoria linha a linha do motor **NF-e (Modelo 55)** e **NFC-e (Modelo 65)** do Corvo: camada SEFAZ SOAP 1.2 + mTLS HTTP/1.1, cadeia ICP-Brasil, XMLDSig, `xmllint-wasm` (`PL_010h_v1.03`), 12 autoridades + SVC-AN/SVC-RS, `CadConsultaCadastro4`, IBPT, DANFE PDFKit, eventos (Cancelamento, CC-e, Inutilização) e **lacunas reais para venda de equipamentos**. |
| **05** | [05-comparativo-corvo-vs-facila.md](./corvo-nfse-analysis/05-comparativo-corvo-vs-facila.md) | **Comparativo Lado a Lado (40+ dimensões)** entre `corvo-nfse` e Facila, onde o Facila já é superior e **auditoria real de bugs críticos, vulnerabilidades de segurança e dívidas técnicas encontrados no código atual do Facila** (com arquivos e linhas exatos). |
| **06** | [06-arquitetura-nfe-venda-equipamentos-facila.md](./corvo-nfse-analysis/06-arquitetura-nfe-venda-equipamentos-facila.md) | **Blueprint completo de engenharia** para implementar Catálogo de Produtos/Equipamentos, Pedidos de Venda e **NF-e Modelo 55 nativa** no Facila (100% aderente às convenções Drizzle/DAL/Actions/Policies/R2), cobrindo Simples/MEI e Lucro Presumido/Real, transporte, duplicatas/Inter, número de série/IMEI, portal 2ª via e Pacote do Contador. |
| **07** | [07-roadmap-melhorias-facila.md](./corvo-nfse-analysis/07-roadmap-melhorias-facila.md) | **Plano de Ação Priorizado (P0 → P3)** com escopo, esforço estimado, riscos, dependências, critérios de aceite e sequência recomendada de execução. |

---

## Resumo Executivo em 60 Segundos

1. **O `corvo-nfse` é uma referência técnica excepcional** (2.679 arquivos, 110 migrations, 864 arquivos de teste, Clean Architecture/DDD, motor próprio de NF-e/NFC-e em TypeScript puro sem gateway pago, integração com a Calculadora RTC oficial e padrões exemplares de resiliência fiscal).
2. **Atenção jurídica imediata:** o repositório é licenciado sob **`AGPL-3.0-only`**. **Não se pode copiar/adaptar trechos de código diretamente para dentro do código-fonte proprietário do Facila** sem acionar o copyleft de rede (que exigiria abrir o código do Facila). Contudo, é 100% legítimo: (a) usar o Corvo como referência arquitetural e reimplementar em *clean-room* usando os mesmos manuais públicos da SEFAZ/XSDs oficiais e bibliotecas **MIT** (`open-nfse`, `xml-crypto`, `xmllint-wasm`, `pdfkit`, `undici`, `calculadora-rtc-regime-regular`), ou (b) operá-lo sem modificações como microserviço separado via API REST.
3. **Atenção técnica imediata sobre NF-e no Corvo:** apesar de extraordinariamente bem escrita, a NF-e do Corvo **ainda não foi homologada contra a SEFAZ real** (aguarda spike com certificado A1 + IE) e cobre **apenas Simples Nacional e MEI (`CRT 1/4`, CSOSN `101/102/400/500`)**, **sem Lucro Presumido/Real (`CRT 3`), sem frete/transportadora (`modFrete=9` fixo), sem devolução (`finNFe=4`), sem duplicatas (`cobr`) e sem rastreamento de serial/IMEI**. Para um ERP que vende equipamentos e já atende Lucro Presumido/Real como o Facila, **reimplementar um motor NF-e nativo clean-room sob medida é estrategicamente muito superior** a depender do escopo restrito do Corvo.
4. **Ganho imediato (P0) na comparação com o Facila:** a auditoria revelou **3 achados críticos já presentes no Facila hoje** que devem ser corrigidos antes de qualquer expansão:
   - Exposição do certificado A1 (`.pfx` descriptografado e senha em texto plano) via `GET /api/issuers/[id]/certificate` para qualquer `member` da empresa;
   - Bug no `catch` de `emit-service-invoice.ts` que pode **deletar o registro de uma NFS-e já autorizada na Sefin** caso o upload no R2/DANFSe/DB falhe após a autorização;
   - Ausência de reconciliação `fetchDpsStatus` pós-timeout (risco real de **emissão duplicada de NFS-e**).
