# Facila Campo (Expo Mobile App)

App offline-first para técnicos de campo do **Facila ERP**, espelhado na arquitetura limpa do Síndico Pro (Expo SDK 58 + Expo Router + `Stack.Protected` + `reactCompiler: true` + CNG).

## Comandos
- Instalar dependências (hoisted via `.npmrc`): `pnpm install`
- Adicionar pacote nativo Expo: `npx expo install <pacote>`
- Rodar Metro: `pnpm start`
- Typecheck: `pnpm typecheck`
- Lint: `pnpm lint`
- Testes: `pnpm test`
- Build APK interno (EAS): `npx eas-cli@latest build --profile apk --platform android`

## Regras
- Nunca commitar `ios/` ou `android/` (CNG — configurar comportamento nativo via `app.json`).
- Este pacote é intencionalmente excluído do `pnpm-workspace.yaml` (`!apps/mobile`) para evitar conflitos de symlinks no Metro bundler.
- Toda escrita em campo passa pelo SQLite local + fila `sync_outbox` com `clientMutationId` idempotente.
