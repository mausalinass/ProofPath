# Progress — Approved studio alignment

Local review on 2026-12-09. Reference: `output/progress-studio/` (approved visual study). Runtime: `apps/web`. No AWS deployment, infrastructure mutation or production data operation.

## Screen review

| Screen | Alignment and preserved behavior |
| --- | --- |
| Public home | Approved typography, white surfaces, green actions and independent floating layers; route illumination is controlled by scroll. |
| Login | One responsive form/scene grid, approved title size, password visibility, recovery and actual session creation. |
| Registration | Same scene and form hierarchy; retains surname, password confirmation and privacy consent required by the real flow. |
| Recover access | Approved two-column scene; actual recovery request and server errors retained. |
| Reset password | Same composition; actual email/token/password validation retained. |
| Verify email | Same composition; actual verification token and response retained. |
| My workspace | Continue card + sources, full-width saved offers, then plan/profile; real evidence filters remain in an expandable section. |
| Opportunities | Search and status filters above full-width offer rows; no permanent narrow sidebar. |
| Add offer | Main form + evidence guidance; original description limits, save/extraction flow and error recovery retained. |
| Match | Score summary + employer/next-step panels, followed by full-width trace. Editing, confirmation and tracking remain below the summary. Immutable match IDs and scoring are unchanged. |
| Sources | Curriculum first, GitHub second, with layered illustrations above their content. Direct management links; optional upload remains in an expandable section. |
| Curriculum | Review/active version left, upload/version management right. Parsing, corrections, confirmation, download, retry and cancellation retained. |
| GitHub | Repository picker left, evidence/access right. One row per repository; explicit selection, removal, synchronization and scan/retry controls remain. |
| Profile | Real identity/form left, evidence and history right. No duplicate link bar above the form. |
| History | Approved heading and full-width list. Uses the two actual paginated match/evaluation feeds rather than inventing the studio's combined feed or sample entries. |
| Settings | Preferences/history left, connection/data controls right. Language and motion persist in this browser; actual revocation/deletion confirmations retained. |
| Privacy | Centered reading width and external heading. Full provider/retention/deletion disclosures are kept instead of the studio's shorter illustrative legal copy. |

## Fidelity boundary

The approved study supplies composition and visual tokens, not career data or authentication rules. Real loading, empty, error, consent, review and immutable-history behavior remains. Forms may be taller than their mockups because their required fields and security confirmations are not removed. Native file inputs use the browser's own language. User-entered text, file names, repository names and quoted source evidence are never automatically translated.

The global style remains the approved soft Bento design (Manrope, light surfaces, restrained borders, green actions), not the earlier superseded hard-shadow collage proposal. Account actions are in the avatar menu. Floating CSS layers, scroll-driven route and reduced-motion support remain intact.

## Verification and recovery

The browser regression in `apps/web/e2e/sprint3-5.spec.ts` now checks all 17 route variants in Spanish/English at 1440, 768, 390 and 320 pixels (136 combinations). It checks horizontal overflow, expected grid column counts, document language and JavaScript errors; desktop/mobile screenshots are written to the ignored test-results directory. Compare them to the approved reference, not only to a viewport-overflow assertion.

Tests use a real isolated local API, PostgreSQL and Worker test host with synthetic accounts/documents and a fixture LLM provider. They do not establish live GitHub/OpenAI or AWS staging health. The existing browser suites cover session/profile persistence, upload/extraction/review/confirmation, requirement review, deterministic match, tracking, immutable history, locale persistence and motion preferences.

No backend/schema changes are included. Recovery is reverting this frontend commit or restoring the preceding immutable frontend build; no database rollback or deletion is needed. Any AWS rollout remains a separate owner-approved step. The pre-existing CI dependency security blocker remains open until independently resolved.

Local result: production build, ESLint, 19 frontend tests, ES/EN static catalog gate and brand gate passed. Five real local browser journeys passed, including the 136-view screen matrix, with no JavaScript errors or horizontal overflow. Backend code was not changed and backend unit tests were not rerun for this presentation correction. Screenshots and the local fixture database are not release evidence for AWS or external providers.
