# Progress frontend integration — local candidate

## Implemented

The approved soft Bento studio is now integrated into the React frontend. The supplied logo uses a 174px container so the final s is visible. Light surfaces, Manrope, quiet borders, rounded cards, dark text and green primary actions replace the prior hard-shadow presentation. Fonts and their SIL license are self-hosted under public/fonts so the existing font-src self policy remains valid.

The public landing, authentication, registration, recovery, verification, sources, résumé, GitHub, profile, dashboard, offers, matching, tracking, settings and privacy retain their existing real API functions. Independent illustration DOM layers float softly. Scroll alone controls the route illumination. System reduced-motion is honored and Settings stores an optional illustration-motion preference in this browser. The pause control is removed from the header and replaced with profile and settings navigation.

Dashboard offers link to the real saved jobs. The jobs workspace adds search and a direct add-offer entry. The employer URL is available regardless of match score or confirmation, accepts HTTP/HTTPS only and opens separately without sending an application or marking it applied. The existing tracking form remains the user's explicit way to record status.

The new History page uses the authenticated, cursor-paginated evaluations and matches endpoints. A historical match link fetches its specific immutable match ID; it does not replace it with the latest result, including when the current offer has changed. Repo removal persists the reduced selection through the existing API and invalidates evidence queries. Installation scope still requires the owner's GitHub consent. Existing maximum selection of five is preserved.

VITE_PROGRESS_FRONTEND_ENABLED=true exposes the new employment navigation and dashboard offer panel in production. Development enables them automatically. Existing direct authenticated routes and backend authorization remain available independently of this navigation flag. Revert the immutable frontend artifact to restore the prior full presentation; this flag is not a complete design rollback.

## Validation

- Frontend build and ESLint pass.
- 16 frontend tests pass, including new history pagination, access-error rendering and switching to the evaluation endpoint.
- scripts/brand-inventory.mjs --check passes.
- Browser review script apps/web/scripts/progress-review.cjs runs against a local Vite server on 4198 using intercepted synthetic API responses. It covers 16 route variants at desktop and mobile widths, login UI, saved offer links, immutable match fetching, persisted repository-selection request, scroll illumination and reduced motion. The review report and screenshots are generated in output/progress-integration, which is ignored by Git.
- Additional browser assertions reject a javascript source URL and check the motion preference survives reload.

These are frontend checks with synthetic API interception. They do not establish successful authentication against the live API, real document extraction, Worker health, backend isolation or staging health. No AWS deployment, OAuth edit, database change or live-account action was performed. Backend code is unchanged in this patch. The existing external CI security advisory remains subject to a fresh CI run and is not waived.

## Known scope and next validation

The subsequent bilingual work is complete for fixed UI copy and the Settings selector. Real local API journeys now pass. See Progress_Bilingual_Validation.md for the current results and external-provider limits. No simulated language selector or fabricated career data is included in the real app. The approved studio remains a visual reference, not the runtime.

Before AWS deployment, obtain the owner's explicit approval, record previous frontend artifact/CloudFront versions, build with the intended navigation flag, and validate the real authenticated A/B journeys with synthetic documents. Verify history ownership, upload/confirmation, selected repo scans, offer confirmation, deterministic matches and tracking. Do not call the release ready until live checks and security gates are complete. Restore the preceding frontend artifact on regression, without database rollback or data deletion.

## Approved-screen layout correction — 2026-12-07

A copied study rule made the outer .auth section a two-column grid, while the real AuthPage already had its own .auth-layout grid. This nested layout compressed both the form and illustration and placed the footnote in a second column. The former overflow-only checks did not detect this because the narrow content still fit the viewport.

Removed the conflicting study grid rule. The outer auth section is now a block and only auth-layout owns the responsive columns. Restored approved form width, scene proportions, full-width footnote, password-toggle placement and an unclipped goal card. Recovery and privacy use a single centered card. Narrow widths use the full-width form. Unauthenticated protected paths now show public navigation alongside the access form. Auth functions, languages and data handling are preserved.

The visual review covered 84 unauthenticated views (six routes, seven widths, two languages) with no JavaScript errors, horizontal overflow or compressed desktop form/scene. The browser regression now asserts outer display mode, minimum form/scene widths and footnote position. The updated regression, frontend build, ESLint, 19 frontend tests, translation gate and brand gate passed. No backend or AWS changes were made.

## Whole-app study alignment — 2026-12-09

Supersedes the auth-only correction above: recovery, reset and verification now share the approved illustrated scene. All 17 route variants have been compared with the study, with real API functions retained. See `Progress_Studio_Alignment.md` for the per-screen changes, intentional differences required by real data/security controls, browser matrix and deployment boundary.
