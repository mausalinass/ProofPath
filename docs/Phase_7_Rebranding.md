# Phase 7 — Progress branding and screen-reference checkpoint

## Scope and evidence

Baseline is the commit captured by tag `phase7-prebrand-20261207`. Branch `phase-7-rebrand` builds on `phase-6-model`. Public application branding is centralized in `apps/web/src/brand.ts` and email branding in `ProductBrand.cs`, one constant per runtime. Vite injects the frontend constant into static HTML. Existing appearance and motion are preserved.

Technical identities are intentionally retained: assemblies/namespaces, EF migration metadata, PostgreSQL roles and tenant setting, Identity cookie names, Data Protection application and purpose strings, storage roots, GitHub user-agent and repository URLs, AWS resource names and secret references. Changing these is unnecessary for public branding and could invalidate sessions or protected data. Historical documentation remains an audit record. README introduces Progress as the current product.

`node scripts/brand-inventory.mjs` produces CSV and JSON under `output/phase7` without source content. Categories are heuristic and require human review. `node scripts/brand-inventory.mjs --check` rejects legacy references unless an exact path, trimmed-line SHA256, occurrence bound and reason appear in `scripts/brand-exceptions.json`. Exceptions preserve technical and historical references, not new visible product copy. The scanner covers tracked and nonignored untracked text, not binary assets or live AWS/DB configuration. CI runs the gate.

## User-approved product rules for the subsequent UX implementation

- New visitors start in Spanish, regardless of browser language. English is chosen in Settings and the choice is remembered.
- Add an offer using a link or pasted job description. Current backend accepts description text; source URL is metadata only. Link ingestion is a future feature, not an existing capability.
- Match results inform the user. Any score allows opening the employer application. Do not auto-submit or claim a submitted application after merely opening a link.
- Keep approved cream, green and yellow layered Collage appearance until screen references are reviewed.
- Any new employment UX goes behind a feature flag after approval.

## Stop point

Implementation stops at the screen-reference checkpoint requested by the owner. Full ES/EN translation and preference storage are not implemented in this branding patch. They require a separate complete interface pass with the screen work; current application still contains mixed-language legacy text. No claim of complete bilingual readiness is made.

No AWS deployment, OAuth edit, credential update or database operation is authorized by this patch. Owner explicitly requires approval before such changes. Staging and production are unchanged. Phase 7 remains partial until deployment is approved and staging verification completes. Production remains unauthorized.

## Validation and recovery

Run frontend build, lint and tests, backend tests, brand gate and diff check. Staging after approval must confirm readiness, login/logout, OAuth, A/B isolation, synthetic PDF/DOCX processing, matching and history. Record task/image versions before deploying. Restore prior immutable images on regression; never restore or delete database contents for a branding rollback. Keep the prebrand tag and revert this patch using a new revert commit if already shared.

The last known Phase 6 CI containers-and-security failure was an existing development dependency advisory. Do not disable that gate or assert it is resolved without a new successful run.

## References requested from owner

Provide reference screens for opportunities/home, adding an offer, match detail, profile/evidence, history, settings/language, and optionally login/signup. For each screen identify the aspects to adopt (hierarchy, actions, layout, animation) and those to avoid. Review proposed mobile behavior and empty/loading/error states before implementing. No external image generator or paid asset generation is required at this checkpoint.

## Local results — 2026-12-07

Frontend production build, ESLint and all 13 frontend tests passed. The built HTML contains Progress and no unresolved brand placeholder. The brand gate passed and a temporary new legacy-brand reference was correctly rejected, then removed. Backend compiled successfully and 72 tests passed. The remaining 45 tests failed during Docker/Testcontainers initialization because the local Docker Linux engine pipe is unavailable. They have not been validated in this execution and must run with Docker available or in CI. No staging tests were executed. This is a checkpoint, not phase completion.
