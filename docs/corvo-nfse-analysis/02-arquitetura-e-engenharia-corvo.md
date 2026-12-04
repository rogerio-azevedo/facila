# 02 — Mergulho Profundo na Arquitetura e Engenharia do `corvo-nfse`

Este documento disseca os **padrões arquiteturais e de engenharia de produção** que tornam o `corvo-nfse` uma referência de excelência em sistemas fiscais críticos — destacando exatamente **como funciona no Corvo** e **o que o Facila pode adaptar** (em *clean-room*).

---

## 1. Separação de Processos: API Rápida vs Worker Resiliente

O Corvo compila um único codebase backend (`api/`), mas em produção sobe **dois processos separados** (`deploy/docker-compose.yml`):

- **API (`dist/main.js`, porta 3000):** recebe requisições HTTP/MCP, valida DTOs, adquire lock transacional, checa idempotência, grava a nota em estado `queued` junto com a mensagem na `outbox_messages` e responde **`202 Accepted` em milissegundos**. **A API nunca fala diretamente com Sefin ou SEFAZ** durante uma emissão.
- **Worker (`dist/main.worker.js`, `CORVO_RUNTIME_ROLE=worker`, porta 3002 health):** executa o `OutboxRelay`, processadores BullMQ (filas separadas de produção e `*-test`), reconciliação, geração de PDF, envio de e-mails, webhooks de saída, sincronização com o portal e monitores de conectividade.

### Por que isso importa para o Facila?
Hoje o Facila executa toda a emissão de NFS-e, geração de DANFSe, upload no R2 e disparo de boletos **dentro de Server Actions síncronas na Vercel** (sujeitas a timeout de função serverless, duplo clique, queda de aba do usuário e impossibilidade de faturar 500 contratos sem deixar o navegador aberto).

---

## 2. Transactional Outbox + Advisory Lock + Atomicidade

Arquivo de referência: `docs/architecture.md`, `modules/invoice/application/outbox-relay.ts`, `modules/invoice/application/invoice-lifecycle.service.ts`.

```mermaid
flowchart TD
  REQ["POST /v1/invoices + Idempotency-Key"] --> TX1

  subgraph TX1["Transação 1 (API — atômica)"]
    direction TB
    L1["pg_advisory_xact_lock('fiscal:tenant')"]
    L2["Checa Idempotency-Key + request_hash"]
    L3["Reserva crédito/franquia"]
    L4["INSERT invoice (queued) + invoice_event"]
    L5["INSERT outbox_messages (ON CONFLICT dedupe_key DO NOTHING)"]
    L1 --> L2 --> L3 --> L4 --> L5
  end

  TX1 -->|"HTTP 202"| RELAY["OutboxRelay (Worker a cada 1-2s)<br/>FOR UPDATE SKIP LOCKED · lease 120s"]
  RELAY --> CALC["CalculateTaxesHandler<br/>Motor Fiscal + RTC"]
  CALC --> TX2

  subgraph TX2["Transação 2 (Worker — atômica)"]
    direction TB
    C1["Salva invoice_fiscal_snapshot imutável"]
    C2["INSERT outbox_messages ('invoice.emit')"]
    C1 --> C2
  end

  TX2 --> RELAY2["OutboxRelay → BullMQ (jobId = emission-{id})"]
  RELAY2 --> EMIT["NfseWorkflowService / NfeEmitHandler"]
  EMIT -->|"Write-Ahead: reserva número + assina + salva XML"| DB1[("Commit ANTES da rede")]
  DB1 --> GOV(["Chamada Sefin / SEFAZ<br/>FORA de transação de banco!"])
  GOV --> TX3

  subgraph TX3["Transação 3 (Transição de Estado)"]
    T1["SELECT FOR UPDATE + valida estado origem"]
    T2["Atualiza nota + evento + settle crédito"]
    T1 --> T2
  end
```

### Invariantes de Engenharia Brilhantes
1. **Claim seguro em concorrência:** o `OutboxRelay` usa `SELECT ... FOR UPDATE SKIP LOCKED` com **lease de 120s** (`claimed_until`) e incremento de `attempts`. Ao concluir (`complete`), liberar (`release`) ou matar (`markDead` após 10 tentativas), o `UPDATE` verifica `status = 'claimed' AND attempts = :expectedAttempts` — assim um worker zumbi atrasado **nunca sobrescreve** o trabalho de outro worker que assumiu após o lease vencer.
2. **Chamada governamental sempre fora de transação DB:** segurar conexão PostgreSQL aberta durante 10–60s esperando a Sefin/SEFAZ esgotaria o pool do banco imediatamente. O Corvo faz *write-ahead* (commit do número + XML assinado + `transmitted_at`), chama o governo fora de qualquer transação, e depois faz o commit do resultado sob `SELECT ... FOR UPDATE`.
3. **Filas gêmeas `live` vs `test`:** cada fila BullMQ de produção (`nfse-emission`, `nfse-reconciliation`, `nfse-doc-prep`) possui uma gêmea `*-test` (`TEST_QUEUE_CONCURRENCY=2`), impedindo que testes em lote de homologação atrasem a emissão real em produção.
4. **Redes de segurança (Self-Healing Schedulers):**
   - `docs-recovery` (a cada 5 min): detecta notas travadas em `processing`/`reconciliation_required` há >5 min ou notas autorizadas sem PDF e reenfileira.
   - `manual-review-sweep` (a cada 30 min): consulta na Sefin/SEFAZ notas em `manual_review`; se o governo confirmar definitivamente inexistência (cStat 217 ou DPS inexistente) após 24h, encerra automaticamente como rejeitada sem nunca reenviar.
   - `stalled-queued-recovery`: recupera notas órfãs em `queued`.

> **Atenção (lacuna admitida honestamente pelo próprio Corvo):** em `docs/architecture.md:300-305`, os autores registram que a `docs-recovery` ainda não usa `jobId` fixo ao reenfileirar reconciliação, podendo acumular jobs redundantes numa queda longa (mitigado pelo lock Redis `nfse:invoice:{id}`), e que webhooks pós-commit são enfileirados em melhor esforço.

---

## 3. Multi-Tenancy com PostgreSQL RLS Compatível com PgBouncer (Transaction Pooling)

Arquivo de referência: `api/src/infra/database/rls-connection-scope.ts` (403 linhas).

Este é um dos arquivos tecnicamente mais impressionantes de todo o repositório — e **diretamente aplicável ao Facila**, que usa **Neon Postgres com PgBouncer em modo Transaction Pooling** (`postgres(connectionString, { prepare: false })`).

### O Problema Clássico
Com PgBouncer em *transaction pooling*, comandos `SET app.current_tenant_id = '...'` (nível de sessão) **vazam entre requisições de clientes diferentes** porque conexões físicas do backend são reaproveitadas entre transações.

### Como o Corvo resolveu (Fail-Closed)
- Usa `AsyncLocalStorage` (`runWithTenant(tenantId, fn)` / `runAsSystem(reason, fn)`).
- Envolve toda conexão retirada do pool (`scopeClient` via `Proxy`) para injetar **exclusivamente configuração local à transação**:
  ```sql
  SELECT set_config('app.current_tenant_id', '<uuid>', true),
         set_config('app.current_auth_user_id', '<uuid>', true),
         set_config('app.system_context', 'off', true)
  ```
- **Para transações explícitas:** intercepta `BEGIN`/`START TRANSACTION` (e `COMMIT AND CHAIN`), injeta `set_config(..., true)` como primeira instrução válida (depois de `SET TRANSACTION`).
- **Para queries autocommit sem parâmetros:** empacota num único round-trip `BEGIN; SELECT set_config(...); <query>; COMMIT`!
- **Para queries autocommit parametrizadas:** executa `BEGIN; set_config(...)` → `<query>` → `COMMIT` (com `ROLLBACK` garantido no erro) sob um *gate* exclusivo por conexão para evitar intercalação concorrente.
- **Role de banco separada (`api/scripts/provision-runtime-role.sql`):** migrations rodam com o *schema owner*; API e worker rodam com uma role `corvo_backend_runtime` **sem privilégio `BYPASSRLS`**, forçando o PostgreSQL a aplicar RLS mesmo em caso de bug no código da aplicação!
- **Worker multi-tenant seguro (`TenantWorkDiscovery.visit`):** descobre em `runAsSystem` apenas os IDs de tenants que têm trabalho pendente (em lotes de 100) e executa cada lote dentro de `runWithTenant(tenantId, ...)`.

---

## 4. Segurança, Certificados A1 e Proteção LGPD

### 4.1 Envelope Encryption (`modules/certificate/infra/aes-encryptor.ts`)
Diferente da criptografia com chave fixa única usada hoje no Facila, o Corvo implementa **Envelope Encryption** pronto para KMS e rotação:
1. Deriva uma **KEK (Key Encryption Key)** via `crypto.hkdfSync('sha256', NFSE_MASTER_KEY, 'nfse-certificate-v1', 'nfse-certificate-kek', 32)`.
2. Para cada certificado enviado, gera uma **DEK (Data Encryption Key)** aleatória de 256 bits + IV aleatório de 96 bits (`AES-256-GCM`).
3. Criptografa o `.pfx` com a DEK (`ciphertext + authTag + blobIv`).
4. Criptografa a DEK com a KEK usando um `dekIv` próprio (`encryptedDek`).
5. **Write-only secret:** o `.pfx` e a senha **NUNCA** são retornados em nenhum endpoint HTTP depois do upload — apenas metadados (`serialNumber`, `issuer`, `subject`, `fingerprint`, `validFrom`, `validUntil`, `taxId`).

### 4.2 Parser Robusto de Certificados ICP-Brasil (`certificate-parser.service.ts`)
- **Associação correta folha ↔ chave privada:** ao abrir o PKCS#12 (`node-forge`), busca o certificado dentro de `certBags` cujo módulo RSA corresponde exatamente à chave privada (`bag.cert.publicKey.n.equals(key.n)`), evitando pegar certificados intermediários da cadeia por engano.
- **Extração oficial de CNPJ ICP-Brasil:** lê primeiro a extensão `subjectAltName` → `otherName` com **OID `2.16.76.1.3.3`** (padrão oficial e-CNPJ ICP-Brasil), recorrendo ao `CN` (`RAZAO SOCIAL:CNPJ`) apenas como fallback — e **nunca** extraindo CNPJs perdidos em campos `OU` (que pertencem à Autoridade de Registro/Certificadora!).
- **Suporte a CNPJ alfanumérico (2026+):** regex `/^[0-9A-Z]{12}\d{2}$/` já pronto para a reforma do CNPJ da Receita Federal.
- **Validação de cadeia ICP-Brasil (`icp-chain.ts`)** no upload e **verificação de validade (`notBefore`/`notAfter`) + match de CNPJ** com a empresa.
- **Cron diário de expiração (`certificate-expiry.scheduler.ts`):** marca certificados vencidos em lote (2 queries, sem N+1), muda status da empresa para `pending_setup` e dispara e-mails de alerta automáticos em **30 dias**, **7 dias** e **no dia do vencimento (0 dias)**!
- **Cache em memória de PEM aberto (`parsed-certificate.cache.ts`):** evita re-executar PBKDF2/ASN.1 do `node-forge` a cada nota emitida.

### 4.3 Proteção de Dados (LGPD) e Anti-SSRF
- **Redação sistemática de PII:** `schema-validator.ts` remove valores de texto dos erros do `xmllint` (`The value '123.456.789-09'` → `The value '…'`); `dps-builder.ts` limpa sequências de 11–14 dígitos; `soap-client.ts` e `cadastro.ts` **nunca logam** XML, CPF, CNPJ, IE, senha ou PFX (apenas `authority`, `service`, `durationMs`, `httpStatus`, `outcome`).
- **Links de download sem vazar token em log:** `/d/<token>/pdf` e `/d/<token>/xml` não registram o token nos access logs, permitem revogação (`regenerateLink: true`) e bloqueiam download de nota cancelada.
- **Proteção SSRF em Webhooks (`url-safety.validator.ts`):** valida DNS e recusa IPs privados, loopback, link-local, CGNAT, multicast e NAT64/6to4 **tanto no cadastro quanto no momento da entrega** (proteção contra DNS rebinding).
- **Anti-spoofing de IP (`PROXY_SHARED_SECRET`):** impede forja de `X-Forwarded-For` / `CF-Connecting-IP` nos rate limits.

---

## 5. Resiliência de Rede Governamental (Ouro Operacional para o Brasil)

Quem opera emissão fiscal no Brasil conhece os problemas reais: Sefin/SEFAZ fora do ar, HTTP 429/503 intermitente, e bloqueio de rotas/IPs internacionais (Vercel/AWS us-east-1/Hetzner) pelo SERPRO ou por SEFAZs estaduais. O Corvo construiu **4 camadas integradas** para isso:

1. **Circuit Breaker com Quórum Multi-Tenant (`FiscalPortalBreaker`):**
   - Só abre o disjuntor compartilhado quando falhas de indisponibilidade vêm de pelo menos `NFSE_PORTAL_BREAKER_MIN_TENANTS` (padrão `2`) contas distintas.
   - **Por quê?** Impede que 1 cliente com certificado revogado/quebrado derrube a emissão de todos os demais clientes da plataforma!
   - Disjuntores separados por autoridade (`sefin`, `nfe-sp-1`, `nfe-svrs-1`, `nfe-svcan-1`, etc.).
2. **Rate Limiter Distribuído por Host Governamental (`GovRateLimiter`):**
   - Controla cadência global no Redis separando `sefin` (emissão/cancelamento/consulta) de `adn` (parâmetros municipais/NSU).
   - Ao receber `429` ou `503` com `Retry-After`, pausa automaticamente todas as réplicas pelo tempo exato pedido pelo governo.
3. **Classificador de Conectividade Multi-Sonda (`portal-reachability`):**
   - Sonda a cada minuto 4 alvos: `sefin.nfse.gov.br`, `adn.nfse.gov.br`, `www.gov.br` (controle governamental) + SEFAZs ativas, e um host externo fora do governo.
   - Classifica com precisão matemática (`reachability.classifier.ts`):
     - `ok`: tudo respondendo.
     - `portal_down`: Sefin não responde, mas `www.gov.br` ou SEFAZ responde → problema é do portal NFS-e.
     - `gov_unreachable_from_us`: nenhum host `.gov.br` responde, mas internet externa responde → problema é a rota/IP do nosso provedor de nuvem!
     - `no_internet`: nada responde.
     - `emission_failures`: sondas TCP passam, mas emissões reais falham.
   - Avisa `OPS_ALERT_EMAILS` na queda e na recuperação, e alimenta a página pública `/status` (`GET /fiscal-portal/status`).
4. **Proxy de Failover mTLS End-to-End (`scripts/gov-proxy/gov-proxy.mjs`):**
   - Script Node.js de apenas **114 linhas sem nenhuma dependência externa** que roda numa VPS brasileira barata.
   - Implementa um túnel `HTTP CONNECT` autenticado (comparação `timingSafeEqual` em SHA-256) estritamente restrito à **porta 443** e a uma **allowlist fechada de 32 hosts governamentais** (Sefin, ADN, todas as SEFAZs e SVCs).
   - **Nunca descriptografa o tráfego** — o mTLS com o certificado A1 da empresa continua ponta a ponta entre o servidor da aplicação e a Sefin/SEFAZ!
   - Só é ativado automaticamente pelo `GovRouteSelector` quando o monitor detecta `gov_unreachable_from_us`.

---

## 6. Módulos de Produto e Plataforma Dignos de Destaque

| Módulo | Arquitetura / Diferencial no Corvo | Valor Potencial para o Facila |
|---|---|---|
| **Webhooks de Saída (`webhooks-config`)** | Outbox próprio, HMAC-SHA256 (`X-Corvo-Signature`), 5 tentativas escalonadas (0s, 60s, 160s, 15m, 30m), timeout 10s, anti-SSRF, histórico consultável. | Alto (para clientes ERP integrarem Facila a e-commerce/CRM próprio). |
| **Integrações de Pagamento (`integrations`)** | Arquitetura Strategy + Adapter + Registry + **Inbox persistente** com lease + **Idempotência dupla** (identidade da entrega vs identidade econômica da operação faturável) + **pedido congelado** antes da emissão + proteção contra eventos fora de ordem (reembolso não é revertido por webhook atrasado). Conectores: Stripe, AbacatePay, Woovi, PushinPay, Hotmart, Kiwify. | Médio/Alto (excelente padrão para evoluir webhooks do Banco Inter e futuros gateways de pagamento/e-commerce de equipamentos). |
| **Servidor MCP Remoto (`mcp`)** | OAuth 2.0 com tela de consentimento por workspace e ambiente (`test`/`live`), 30+ tools com anotações (`readOnlyHint`, `destructiveHint`, `idempotentHint`) e **padrão two-step `confirm: true`** (sem `confirm: true`, ações destrutivas ou em lote apenas retornam preview!). | Alto como diferencial competitivo de IA no Facila ("Emita a nota e o boleto do cliente X pelo Claude/Cursor"). |
| **Importação de Planilhas (`import`)** | Upload CSV/Excel → parsing assíncrono em fila (`import-read`) → revisão linha a linha na UI com correção de erros → emissão em blocos de 50 (`import-emit`) com contadores ao vivo. | Médio/Alto (importação de clientes, catálogo de equipamentos e pedidos/notas em lote). |
| **Agendamento e Recorrência (`invoice-schedule`)** | Emissão agendada (`SCHEDULE`) ou recorrente (`WEEKLY`/`BIWEEKLY`/`MONTHLY`), rodadas às 09h BRT em dias úteis, notificação por e-mail em falha, histórico de execuções. | Médio (o Facila já tem Contratos + Billing Runs, mas ainda depende de clique manual para faturar/emitir). |
| **Observabilidade & Governança** | OpenTelemetry (traces + métricas + histogramas de duração + métricas de pool PostgreSQL), Pino estruturado, Sentry com source maps/canary, `assert-no-skipped-tests.mjs`, `entity-drift.ts` (teste garantindo alinhamento ORM ↔ migrations). | **Crítico** (o Facila hoje tem zero observabilidade estruturada e apenas 8 arquivos de teste). |
