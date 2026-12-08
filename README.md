# Facila ERP — Monorepo

Monorepo gerenciado com **pnpm workspaces** e **Turborepo**.

## Estrutura

- `apps/web` (`@facila/web`) — Aplicação web/ERP em Next.js 16, Drizzle ORM (Neon Postgres), Auth.js, Tailwind 4 e shadcn/ui.
- `apps/mobile` *(Fase 3)* — App Expo / React Native do técnico em campo (isolado do workspace pnpm via `!apps/mobile` para compatibilidade com Metro).
- `packages/shared` (`@facila/shared`) — Contratos Zod, enums e regras puras de domínio compartilhadas entre Web e Mobile (zero dependência de runtime Node/Next/RN).
- `docs/` — Estudos técnicos e blueprints arquiteturais.

## Comandos principais (na raiz)

```bash
pnpm install
pnpm dev          # sobe os apps em modo dev via Turborepo
pnpm dev:web      # sobe apenas apps/web (http://localhost:3000)
pnpm build        # build de produção
pnpm lint         # lint + typecheck dos pacotes
pnpm typecheck    # checagem TypeScript
pnpm test         # suíte Vitest em todos os pacotes
```

## Banco de dados (`apps/web/drizzle`)

Configure `apps/web/.env` a partir de `apps/web/.env.example` e execute na raiz:

```bash
pnpm db:generate
pnpm db:migrate
pnpm db:studio
```

## Deploy na Vercel

Configure **Root Directory** do projeto na Vercel para `apps/web`. A Vercel detecta automaticamente o `pnpm-workspace.yaml` na raiz, instala `@facila/shared` e respeita o `apps/web/vercel.json`.
