# Progress

Career-evidence web app: résumé + GitHub evidence → job matching. Public brand is **Progress**;
the internal name (namespaces, folders, cookies, database roles) stays as is. Do not rename it.

## Layout

- `apps/backend`: .NET 10. `Domain` ← `Application` ← `Infrastructure` ← `Api` and `Worker`.
- `apps/web`: React 19 + Vite. Hand-written router in `src/App.tsx`, typed client in `src/api`.
- `infra`, `scripts`: hosting, migration and verification tooling. AWS files are historical.

## Checks (run from the repository root)

- Backend: `dotnet build apps/backend/ProofPath.slnx`, then `dotnet test apps/backend/ProofPath.slnx --no-build` (needs Docker running).
- Frontend, inside `apps/web`: `npm run lint`, `npx tsc -b --noEmit`, `npm run check:i18n`, `npm test`.
- Browser: `scripts/test-browser-journeys.ps1`.
- Scripts: `node --test scripts/*.test.mjs`.
- Brand gate: `node scripts/brand-inventory.mjs --check`. Exceptions match exact lines, so moving a
  line that contains the internal name needs a reviewed entry in `scripts/brand-exceptions.json`.

## Rules

- Never print secret values. Never touch production, cost, DNS, secrets, schema or test-account
  passwords without the owner's explicit approval in chat.
- Never weaken security controls or CI checks to make progress.
- Keep behaviour changes and refactors in separate commits. Behaviour fixes come with a test.
- Every function has a 1–2 line comment in English: what it does, not how (`///` in C#, JSDoc in TS).
- User-visible text goes through `t(...)` with Spanish and English entries.

## Leave intact unless the owner asks

- `PostgresAnalysisQueue` (lease and `SKIP LOCKED` concurrency), `DatabaseTenantContext` and RLS
  policies (tenant isolation; the setting is per session, so never use a transaction pooler),
  `KeyRingProtection`, `Domain/Matching/Matching.cs` (`matching-v1` scores are frozen), migrations.
- Middleware order in `Api/Program.cs`.

## State

The repository is public. Local working notes live in `docs/migracion-claude-code/`, which is excluded from
Git on purpose: do not commit them. Pending work uses the IDs P-01 to P-13 defined there.
