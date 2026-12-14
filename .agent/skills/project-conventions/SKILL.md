---
name: project-conventions
description: Convenções do ERP Facila (Next 16, DAL, Auth.js, Drizzle, multi-empresa com super_admin). Use ao criar módulos, actions, telas, schemas, auth ou alterar arquitetura. Sempre aplicar junto com vercel-react-best-practices ao escrever ou revisar UI React/Next.
---

# Convenções do projeto Facila

## Estrutura Monorepo

O repositório é um monorepo gerenciado com **pnpm workspaces + Turborepo**:

- `apps/web/` (`@facila/web`) — Aplicação Next.js 16 (todos os caminhos `src/...` e `drizzle/` abaixo vivem dentro de `apps/web/`).
- `packages/shared/` (`@facila/shared`) — Contratos Zod, enums e máquinas de estado puras compartilhadas entre Web e Mobile (zero dependência de Node/Next/RN).
- `apps/mobile/` — App Expo/React Native (excluído do workspace pnpm via `!apps/mobile` para evitar conflito Metro ↔ symlinks).

## Stack

Next 16+ · React 19+ · TypeScript · Tailwind 4 · shadcn/ui · PostgreSQL (Neon) · Drizzle · Zod · Auth.js · Zustand (estado global de UI) · Turborepo

## Gerenciamento de pacotes

- Use **exclusivamente pnpm** para instalar dependências e executar scripts.
- `pnpm-lock.yaml` é o único lockfile do projeto; não criar ou manter `package-lock.json`, `yarn.lock` ou `bun.lock`.
- Exemplos: `pnpm install`, `pnpm add <pacote>`, `pnpm add -D <pacote>` e `pnpm <script>`.
- Não usar `npm`, `npx`, `yarn` ou `bun`. Para CLIs temporárias, usar `pnpm dlx`.

## Skill complementar (obrigatória na UI)

Ao criar, alterar ou revisar páginas, componentes, Server Actions ou data fetching, **leia e siga** [vercel-react-best-practices](../../../.agents/skills/vercel-react-best-practices/SKILL.md).

- Comece pelo `SKILL.md` da Vercel; abra só as rules relevantes em `rules/` (não carregue o `AGENTS.md` inteiro).
- Prioridade crítica: waterfalls (`async-*`), bundle (`bundle-*`), server (`server-*`).
- Conflito: **esta skill manda** em pastas, DAL, auth, tenant e segurança. A da Vercel manda em performance React/Next (RSC, serialização, Suspense, imports).

## Modelo de acesso

- **Plataforma Facila** + `super_admin` (você)
- **`companies`** = empresas que contratam o ERP (tenant)
- **`clients`** = clientes finais da company (CRM — contratos, NF)
- Papéis por company: `admin` | `member` | `sales` (vendedor isolado do financeiro/fiscal sensível) | `technician` (técnico de campo isolado do financeiro/fiscal)
- `activeCompanyId` vem **só da sessão JWT**, nunca do cliente (FormData, query, etc.)

## Rotas (`src/app`)

`src/app` é a pasta do App Router do Next. Rotas são irmãs, sem grupo `(app)` dentro.

```
src/app/
  layout.tsx + page.tsx + globals.css
  (auth)/login  register     → /login, /register   (grupo só de layout)
  dashboard/                 → /dashboard
  platform/companies/        → /platform/companies
  api/auth/[...nextauth]/
```

Módulos futuros: `src/app/clients/`, `src/app/contracts/` — cada um com `page.tsx` (e `layout.tsx` se precisar do AppShell).

## Onde colocar cada coisa

| O quê | Onde |
|-------|------|
| Página / layout | `src/app/` |
| Server Action (porta fina) | `src/actions/` |
| Backend (DAL, auth, db) | `src/server/` — sempre `import "server-only"` |
| Schemas Zod | `src/schemas/` |
| UI shadcn | `src/components/ui/` |
| Estado global/compartilhado de UI | `src/stores/` — usar Zustand; **nunca** dados de negócio |
| Cabeçalho de página (título/ações) | `src/components/page-header.tsx` — declarado na page, renderizado no `AppShell` |
| Módulo de domínio | `src/modules/<nome>/` |

## Cabeçalho de página (header único)

Toda página autenticada (dentro do `AppShell`) declara título, descrição e ações com `<PageHeader />`. O `AppHeader` sticky do layout renderiza esse conteúdo — **não** criar segundo cabeçalho (`h1` + botão) no corpo da página.

```tsx
<PageHeader
  title="Clientes"
  description="Cadastro fiscal completo para emissão de notas."
  actions={<Button asChild><Link href="/clients/new">Novo cliente</Link></Button>}
/>
```

Regras:

- **Título de sub-rota** é da página (`Novo cliente`, nome do registro), não o label do módulo na sidebar.
- **Descrição** é opcional; se omitida, a linha some do header.
- **Ações** ficam à direita no header (primária ou secundária, ex.: `Voltar`).
- **Nome da empresa** aparece na sidebar (acima do usuário logado), não no header.
- Páginas RSC continuam RSC; só `<PageHeader />` é client.

## 1:1 entidade → arquivos (critério absoluto)

Toda tabela de negócio (`pgTable`) **obrigatoriamente** tem os quatro arquivos com o **mesmo nome**, na estrutura flat do repo:

```
src/server/db/schema/<entidade>.ts   # Drizzle
src/schemas/<entidade>.ts            # Zod
src/server/dal/<entidade>.ts         # queries/mutações SÓ desta tabela
src/actions/<entidade>.ts            # Server Actions desta entidade
```

Regras **não negociáveis**:

1. **DAL de uma entidade não escreve em outra tabela.** `dal/clients.ts` não faz `insert` em `addresses`.
2. **Orquestração multi-entidade é da Action** (ex.: `createClientAction` abre `db.transaction` e chama `createClient` + `createAddress`).
3. **Zod descreve só a entidade.** Formulários compostos validam `{ client, address }` com schemas separados — sem "super schema" de duas tabelas.
4. **RSC compõe leituras.** Page chama `getClientById` + `getPrimaryAddressForClient` em paralelo — sem join escondido no DAL de outra entidade.
5. **Gate de Zod**: schema só entra no arquivo cujo nome é o da tabela. Se o arquivo não existe, **criar** — nunca colocar no "arquivo mais próximo" (`auth.ts` não é lixeira).
6. **Junction também é 1:1.** `company_members` tem os quatro arquivos próprios (`company-members.ts`), não vive dentro de `companies`.
7. **Exceções** (sem tabela própria): `dal/context.ts`, `dal/session.ts` (pode *ler* via DAL de outras entidades), `policies/`, `actions/geocode.ts`. Auth.js: somente `src/server/db/schema/auth.ts` (`user` + `account` do adapter). `src/schemas/auth.ts` fica **só** com `loginSchema` + `AuthFormState` — company, client, address, member **proibidos** ali.

**Proibido**: entidade nova "de carona" no arquivo de outra; DAL que mistura tabelas; Zod de company/client em `schemas/auth.ts`; `src/modules/` como caminho de entidades de negócio (dois padrões).

## Inventário de entidades (atualizar ao criar tabela)

Consulte antes de criar ou mover arquivos. Cada linha = quatro arquivos com o **mesmo nome** (exceto Auth.js e infra).

| Entidade | Drizzle | Zod | DAL | Actions |
|----------|---------|-----|-----|---------|
| `user` / `account` | `db/schema/auth.ts` | `schemas/users.ts` | `dal/users.ts` | `actions/auth.ts` |
| `companies` | `db/schema/companies.ts` | `schemas/companies.ts` | `dal/companies.ts` | `actions/companies.ts` |
| `company_members` | `db/schema/company-members.ts` | `schemas/company-members.ts` | `dal/company-members.ts` | `actions/company-members.ts` |
| `company_invitations` | `db/schema/company-invitations.ts` | `schemas/company-invitations.ts` | `dal/company-invitations.ts` | `actions/company-invitations.ts` |
| `company_access_events` | `db/schema/company-access-events.ts` | `schemas/company-access-events.ts` | `dal/company-access-events.ts` | (gravado via `server/users/*`) |
| `password_reset_tokens` | `db/schema/password-reset-tokens.ts` | `schemas/password-reset-tokens.ts` | `dal/password-reset-tokens.ts` | `actions/users.ts` |
| `clients` | `db/schema/clients.ts` | `schemas/clients.ts` | `dal/clients.ts` | `actions/clients.ts` |
| `addresses` | `db/schema/addresses.ts` | `schemas/addresses.ts` | `dal/addresses.ts` | `actions/addresses.ts` |
| `contracts` | `db/schema/contracts.ts` | `schemas/contracts.ts` | `dal/contracts.ts` | `actions/contracts.ts` |
| `contract_readjustments` | `db/schema/contract-readjustments.ts` | `schemas/contract-readjustments.ts` | `dal/contract-readjustments.ts` | `actions/contract-readjustments.ts` |
| `accounts_receivable` | `db/schema/accounts-receivable.ts` | `schemas/accounts-receivable.ts` | `dal/accounts-receivable.ts` | `actions/accounts-receivable.ts` |
| `accounts_payable` | `db/schema/accounts-payable.ts` | `schemas/accounts-payable.ts` | `dal/accounts-payable.ts` | `actions/accounts-payable.ts` |
| `billing_runs` | `db/schema/billing-runs.ts` | `schemas/billing-runs.ts` | `dal/billing-runs.ts` | `actions/billing-runs.ts` |
| `billing_communications` | `db/schema/billing-communications.ts` | `schemas/billing-communications.ts` | `dal/billing-communications.ts` | `actions/billing-communications.ts` |
| `billing_run_items` | `db/schema/billing-run-items.ts` | `schemas/billing-run-items.ts` | `dal/billing-run-items.ts` | `actions/billing-run-items.ts` |
| `financial_categories` | `db/schema/financial-categories.ts` | `schemas/financial-categories.ts` | `dal/financial-categories.ts` | `actions/financial-categories.ts` |
| `cost_centers` | `db/schema/cost-centers.ts` | `schemas/cost-centers.ts` | `dal/cost-centers.ts` | `actions/cost-centers.ts` |
| `suppliers` | `db/schema/suppliers.ts` | `schemas/suppliers.ts` | `dal/suppliers.ts` | `actions/suppliers.ts` |
| `bank_accounts` | `db/schema/bank-accounts.ts` | `schemas/bank-accounts.ts` | `dal/bank-accounts.ts` | `actions/bank-accounts.ts` |
| `bank_reconciliation_rules` | `db/schema/bank-reconciliation-rules.ts` | `schemas/bank-reconciliation-rules.ts` | `dal/bank-reconciliation-rules.ts` | `actions/bank-reconciliation-rules.ts` |
| `bank_transactions` | `db/schema/bank-transactions.ts` | `schemas/bank-transactions.ts` | `dal/bank-transactions.ts` | `actions/bank-transactions.ts` |
| `bank_webhook_events` | `db/schema/bank-webhook-events.ts` | `schemas/bank-webhook-events.ts` | `dal/bank-webhook-events.ts` | `actions/bank-webhook-events.ts` |
| `company_finance_settings` | `db/schema/company-finance-settings.ts` | `schemas/company-finance-settings.ts` | `dal/company-finance-settings.ts` | `actions/company-finance-settings.ts` |
| `products` | `db/schema/products.ts` | `schemas/products.ts` | `dal/products.ts` | `actions/products.ts` |
| `service_catalog` | `db/schema/service-catalog.ts` | `schemas/service-catalog.ts` | `dal/service-catalog.ts` | `actions/service-catalog.ts` |
| `stock_locations` | `db/schema/stock-locations.ts` | `schemas/stock-locations.ts` | `dal/stock-locations.ts` | `actions/stock-locations.ts` |
| `stock_balances` | `db/schema/stock-balances.ts` | `schemas/stock-balances.ts` | `dal/stock-balances.ts` | `actions/stock-balances.ts` |
| `stock_movements` | `db/schema/stock-movements.ts` | `schemas/stock-movements.ts` | `dal/stock-movements.ts` | `actions/stock-movements.ts` |
| `asset_units` | `db/schema/asset-units.ts` | `schemas/asset-units.ts` | `dal/asset-units.ts` | `actions/asset-units.ts` |
| `sales_orders` | `db/schema/sales-orders.ts` | `schemas/sales-orders.ts` | `dal/sales-orders.ts` | `actions/sales-orders.ts` |
| `sales_order_items` | `db/schema/sales-order-items.ts` | `schemas/sales-order-items.ts` | `dal/sales-order-items.ts` | `actions/sales-order-items.ts` |
| `service_order_sequences` | `db/schema/service-order-sequences.ts` | `schemas/service-order-sequences.ts` | `dal/service-order-sequences.ts` | `actions/service-order-sequences.ts` |
| `checklist_templates` | `db/schema/checklist-templates.ts` | `schemas/checklist-templates.ts` | `dal/checklist-templates.ts` | `actions/checklist-templates.ts` |
| `service_order_types` | `db/schema/service-order-types.ts` | `schemas/service-order-types.ts` | `dal/service-order-types.ts` | `actions/service-order-types.ts` |
| `service_orders` | `db/schema/service-orders.ts` | `schemas/service-orders.ts` | `dal/service-orders.ts` | `actions/service-orders.ts` |
| `service_order_items` | `db/schema/service-order-items.ts` | `schemas/service-order-items.ts` | `dal/service-order-items.ts` | `actions/service-order-items.ts` |
| `service_order_checklists` | `db/schema/service-order-checklists.ts` | `schemas/service-order-checklists.ts` | `dal/service-order-checklists.ts` | `actions/service-order-checklists.ts` |
| `service_order_events` | `db/schema/service-order-events.ts` | `schemas/service-order-events.ts` | `dal/service-order-events.ts` | `actions/service-order-events.ts` |
| `service_order_attachments` | `db/schema/service-order-attachments.ts` | `schemas/service-order-attachments.ts` | `dal/service-order-attachments.ts` | `actions/service-order-attachments.ts` |
| `mobile_sessions` | `db/schema/mobile-sessions.ts` | `schemas/mobile-sessions.ts` | `dal/mobile-sessions.ts` | `actions/mobile-sessions.ts` |
| `mobile_sync_mutations` | `db/schema/mobile-sync-mutations.ts` | `schemas/mobile-sync-mutations.ts` | `dal/mobile-sync-mutations.ts` | `actions/mobile-sync-mutations.ts` |
| `company_ai_settings` | `db/schema/company-ai-settings.ts` | `schemas/company-ai-settings.ts` | `dal/company-ai-settings.ts` | `actions/company-ai-settings.ts` |
| `ai_usage_logs` | `db/schema/ai-usage-logs.ts` | `schemas/ai-usage-logs.ts` | `dal/ai-usage-logs.ts` | `actions/ai-usage-logs.ts` |
| `contract_service_plans` | `db/schema/contract-service-plans.ts` | `schemas/contract-service-plans.ts` | `dal/contract-service-plans.ts` | `actions/contract-service-plans.ts` |
| `issuer_nfe_settings` | `db/schema/issuer-nfe-settings.ts` | `schemas/issuer-nfe-settings.ts` | `dal/issuer-nfe-settings.ts` | `actions/issuer-nfe-settings.ts` |
| `fiscal_number_sequences` | `db/schema/fiscal-number-sequences.ts` | `schemas/fiscal-number-sequences.ts` | `dal/fiscal-number-sequences.ts` | `actions/fiscal-number-sequences.ts` |
| `product_invoices` | `db/schema/product-invoices.ts` | `schemas/product-invoices.ts` | `dal/product-invoices.ts` | `actions/product-invoices.ts` |
| `product_invoice_items` | `db/schema/product-invoice-items.ts` | `schemas/product-invoice-items.ts` | `dal/product-invoice-items.ts` | `actions/product-invoice-items.ts` |
| `product_invoice_events` | `db/schema/product-invoice-events.ts` | `schemas/product-invoice-events.ts` | `dal/product-invoice-events.ts` | `actions/product-invoice-events.ts` |
| `product_invoice_inutilizations` | `db/schema/product-invoice-inutilizations.ts` | `schemas/product-invoice-inutilizations.ts` | `dal/product-invoice-inutilizations.ts` | `actions/product-invoice-inutilizations.ts` |
| `company_crm_settings` | `db/schema/company-crm-settings.ts` | `schemas/company-crm-settings.ts` | `dal/company-crm-settings.ts` | `actions/company-crm-settings.ts` |
| `crm_pipelines` | `db/schema/crm-pipelines.ts` | `schemas/crm-pipelines.ts` | `dal/crm-pipelines.ts` | `actions/crm-pipelines.ts` |
| `crm_pipeline_stages` | `db/schema/crm-pipeline-stages.ts` | `schemas/crm-pipeline-stages.ts` | `dal/crm-pipeline-stages.ts` | `actions/crm-pipeline-stages.ts` |
| `crm_loss_reasons` | `db/schema/crm-loss-reasons.ts` | `schemas/crm-loss-reasons.ts` | `dal/crm-loss-reasons.ts` | `actions/crm-loss-reasons.ts` |
| `crm_accounts` | `db/schema/crm-accounts.ts` | `schemas/crm-accounts.ts` | `dal/crm-accounts.ts` | `actions/crm-accounts.ts` |
| `crm_contacts` | `db/schema/crm-contacts.ts` | `schemas/crm-contacts.ts` | `dal/crm-contacts.ts` | `actions/crm-contacts.ts` |
| `crm_locations` | `db/schema/crm-locations.ts` | `schemas/crm-locations.ts` | `dal/crm-locations.ts` | `actions/crm-locations.ts` |
| `crm_opportunities` | `db/schema/crm-opportunities.ts` | `schemas/crm-opportunities.ts` | `dal/crm-opportunities.ts` | `actions/crm-opportunities.ts` |
| `crm_activities` | `db/schema/crm-activities.ts` | `schemas/crm-activities.ts` | `dal/crm-activities.ts` | `actions/crm-activities.ts` |
| `crm_events` | `db/schema/crm-events.ts` | `schemas/crm-events.ts` | `dal/crm-events.ts` | `actions/crm-events.ts` |
| `crm_proposals` | `db/schema/crm-proposals.ts` | `schemas/crm-proposals.ts` | `dal/crm-proposals.ts` | `actions/crm-proposals.ts` |
| `crm_proposal_items` | `db/schema/crm-proposal-items.ts` | `schemas/crm-proposal-items.ts` | `dal/crm-proposal-items.ts` | `actions/crm-proposal-items.ts` |
| `crm_proposal_communications` | `db/schema/crm-proposal-communications.ts` | `schemas/crm-proposal-communications.ts` | `dal/crm-proposal-communications.ts` | `actions/crm-proposal-communications.ts` |
| `crm_opportunity_links` | `db/schema/crm-opportunity-links.ts` | `schemas/crm-opportunity-links.ts` | `dal/crm-opportunity-links.ts` | `actions/crm-opportunity-links.ts` |
| `company_contract_settings` | `db/schema/company-contract-settings.ts` | `schemas/company-contract-settings.ts` | `dal/company-contract-settings.ts` | `actions/company-contract-settings.ts` |
| `contract_templates` | `db/schema/contract-templates.ts` | `schemas/contract-templates.ts` | `dal/contract-templates.ts` | `actions/contract-templates.ts` |
| `contract_documents` | `db/schema/contract-documents.ts` | `schemas/contract-documents.ts` | `dal/contract-documents.ts` | `actions/contract-documents.ts` |
| `contract_document_signers` | `db/schema/contract-document-signers.ts` | `schemas/contract-document-signers.ts` | `dal/contract-document-signers.ts` | `actions/contract-document-signers.ts` |
| `contract_document_events` | `db/schema/contract-document-events.ts` | `schemas/contract-document-events.ts` | `dal/contract-document-events.ts` | `actions/contract-document-events.ts` |
| `contract_document_communications` | `db/schema/contract-document-communications.ts` | `schemas/contract-document-communications.ts` | `dal/contract-document-communications.ts` | `actions/contract-document-communications.ts` |

Login (sem tabela): `schemas/auth.ts` · Infra: `dal/context.ts`, `dal/session.ts`

## Regras de arquitetura

1. **Ler dados**: Server Component → DAL direto. Não `fetch` em `/api` próprio.
2. **Mutar dados**: Server Action fina → valida com Zod → chama DAL → `revalidatePath` / `updateTag`.
3. **Route Handlers**: só Auth.js, webhooks, downloads públicos.
4. **`proxy.ts`**: redirect de auth. **Não** substitui authz na DAL.
5. Toda tabela de negócio tem `companyId` (tenant). Tabelas de CRM (ex.: `clients`, `contracts`) também filtram por `ctx.companyId`.

## Fluxo de contexto

```ts
getCurrentContext() // src/server/dal/context.ts
// super_admin + activeCompanyId → act-as
// super_admin sem company → plataforma (DAL de negócio recusa)
// admin | member → companyId da sessão
```

## Checklist rápido (nova entidade de negócio)

- [ ] `src/server/db/schema/<entidade>.ts` (Drizzle)
- [ ] `src/schemas/<entidade>.ts` (Zod)
- [ ] `src/server/dal/<entidade>.ts` (auth + authz; só esta tabela)
- [ ] `src/actions/<entidade>.ts` (orquestra se precisar de outras entidades)
- [ ] Schema com `companyId` se for dado de tenant ou CRM
- [ ] UI em RSC quando possível; `"use client"` só para interatividade
- [ ] Aplicar [vercel-react-best-practices](../../../.agents/skills/vercel-react-best-practices/SKILL.md) (sem waterfalls, sem barrel imports, DTO mínimo no client)
- [ ] Policies em `src/server/policies/` para `can(ctx, action)`

## Banco de dados (migrations)

**Não usar `drizzle-kit push`.** Sempre migrations versionadas em `drizzle/`.

Fluxo ao alterar schema:

1. Editar `src/server/db/schema/`
2. `pnpm db:generate` — gera SQL em `drizzle/`
3. Revisar o `.sql` gerado
4. `pnpm db:migrate` — aplica no Neon

Scripts: `db:generate` · `db:migrate` · `db:studio`

Se o banco já existia antes das migrations (ex.: criado com push), rodar **uma vez**: `pnpm db:baseline`.

Commitar sempre `drizzle/` junto com mudanças de schema.

## Referências

- [architecture.md](architecture.md) — RSC vs Action vs DAL
- [security.md](security.md) — tenant, super_admin, act-as
- [modules.md](modules.md) — criar módulo novo
- [vercel-react-best-practices](../../../.agents/skills/vercel-react-best-practices/SKILL.md) — performance React/Next (Vercel)

## Next.js 16

Leia `node_modules/next/dist/docs/` antes de usar APIs novas. Este projeto usa App Router, Server Actions e `proxy.ts` (não `middleware.ts`).
