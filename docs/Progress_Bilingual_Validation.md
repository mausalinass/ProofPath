# Progress bilingual UI and real local backend verification

## Implemented behavior

The application starts in Spanish when no valid preference exists. Browser language is not used to override this choice. Settings offers Español and English. Changing it updates the current React interface, document language and title immediately without remounting the workspace or translating user content. The choice is remembered in localStorage in this browser and is not synchronized between devices or stored in the account database.

The ES/EN catalog covers fixed UI copy across navigation, landing, account flows, profile, sources, résumé review, repository management, opportunities, requirement review, matching, tracking, recommendations, history and privacy. It includes accessible labels, normal states, known errors and enum display labels. Dates use the selected locale. Backend enum values and IDs remain unchanged; translated option labels have explicit original values. Original résumé quotes, job descriptions, filenames, repositories and profile values retain their original content and language. Deterministic system explanations and recommendation templates are localized separately from source quotations. Unrecognized server/provider messages are preserved rather than silently mistranslated.

The catalog intentionally has aliases for existing English and Spanish source strings so the UI can be migrated without changing contracts. scripts/check-translations.mjs validates both-language entries and checked static JSX text, accessibility labels and literal translation calls. npm run check:i18n is now a CI frontend step. The checker cannot prove translation completeness for arbitrary dynamic provider text or user-generated data.

## Actual local verification — 2026-12-07

- Production frontend build with VITE_PROGRESS_FRONTEND_ENABLED=true passed.
- ESLint, translation gate and brand gate passed.
- All 19 frontend tests passed, including default Spanish, live switching and persistence.
- All 117 backend tests passed with Docker available.
- All five Playwright journeys passed against the actual ASP.NET API and PostgreSQL, with no HTTP API interception in these tests.
- Account registration, profile persistence, logout/login, explicit account deletion and session flow passed with synthetic identities.
- Real PDF parsing, durable Worker extraction, correction, confirmation and persistence passed for a synthetic PDF.
- GitHub evidence, requirement editing/confirmation, deterministic match calculation, tracking, recommendation update, rescan and immutable history detail passed.
- Spanish default, switching to English from Settings, persistence after reload, switching back and unchanged profile content passed.
- Responsive and reduced-motion checks passed, including 320px, 390px, 768px and 1440px across the tested routes. Settings was captured in both languages and checked at desktop and mobile widths.

The PostgreSQL container and private storage for this run were newly created and isolated from existing databases. API was in Testing mode. The test-only Worker host uses a deterministic SyntheticFixtureProvider for LLM extraction and synthetic seeded GitHub evidence. This verifies the real frontend/API/database/queue/confirmation/matching integration without spending provider credits. It does not revalidate live GitHub OAuth, live repository access, OpenAI quality/pricing, ClamAV production settings or AWS staging. Existing backend isolation tests are part of the 117 passing tests.

## Preview and reproduction

The local frontend on 4198 can use the local API on 5001 and the synthetic test Worker host on 5002. These use synthetic local data only. A new synthetic account may be created locally. Test fixtures are never part of the production API or Worker artifact.

For a fresh isolated rerun, stop the local preview API/Worker first and run scripts/test-browser-journeys.ps1. That script creates and cleans up its own test database and private storage. The Playwright server configuration deliberately refuses to reuse unknown running services. On Windows the installed Edge channel is used; other platforms retain the default bundled Chromium.

## Release and recovery

No AWS deployment, infrastructure edit, OAuth edit, secret change or production-database operation was performed. Live staging validation and the previously recorded CI security dependency gate remain required before a release. Browser preference rollback only requires removing progress.language or selecting Español. For application rollback restore the preceding immutable frontend artifact; no account-data migration is required.
