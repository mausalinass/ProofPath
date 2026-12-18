# ProofPath v1 completion checklist

Last audit: 2026-11-04 (frontend local integration; staging evidence retains its recorded dates)

This document is the source of truth for finishing ProofPath v1. Historical sprint documents remain useful as evidence, but this checklist controls the remaining work.

## Definition of complete

ProofPath v1 is complete when every required item below is checked, production is reachable through its final HTTPS domain, the post-deployment checks pass, monitoring and rollback are operational, and no critical or high-severity finding remains open without a documented owner-approved exception.

Routine maintenance after launch (dependency updates, cost review, backup checks, monitoring and future features) is ongoing product operation and does not prevent declaring v1 complete.

## Starting point

- [x] Sprints 1-7 implemented.
- [x] Source code committed and pushed to GitHub.
- [x] AWS staging infrastructure created.
- [x] GitHub App created with read-only repository permissions.
- [x] OpenAI and AWS credentials stored outside Git.
- [x] Completion audit performed.
- [x] Current staging readiness restored; PostgreSQL health is healthy as of 2026-10-26.

## 1. Complete the five remediation sessions

Each session includes its own relevant tests, documentation update, secret scan, commit and push. Routine subtasks should be completed in one continuous execution. Stop only for required login, cost approval or an irreversible external action.

### Session 1 - Stabilize staging

- [x] Diagnose the unhealthy PostgreSQL readiness check.
- [x] Verify RDS state, credentials, networking and ECS connectivity.
- [x] Restore API and Worker health without recreating or losing existing data.
- [x] Confirm `/health/ready` returns HTTP 200.
- [x] Confirm the frontend, login and protected API behavior.
- [x] Review logs for errors and accidental sensitive data.
- [x] Record the cause, fix and recovery procedure.

Exit criterion: frontend, API, Worker and PostgreSQL are stable in staging.

Evidence: [Session 1 staging recovery](Session_1_Staging_Recovery.md).

### Session 2 - Dependencies, Docker and local quality baseline

- [x] Update Vite and affected frontend dependencies.
- [x] Update vulnerable .NET cryptography dependencies.
- [x] Restore Docker Desktop operation.
- [x] Run all backend tests, including Testcontainers tests.
- [x] Run frontend lint, unit tests and production build.
- [x] Run Playwright browser tests.
- [x] Run npm and NuGet vulnerability audits.
- [x] Resolve all critical and high-severity dependency findings.

Exit criterion: builds and tests pass, and no unresolved critical or high dependency vulnerability remains.

Evidence: [Session 2 quality baseline](Session_2_Quality_Baseline.md).

### Session 3 - Integrations and full synthetic journey

- [x] Verify the deployed GitHub App callback URL.
- [x] Verify login and GitHub authorization.
- [x] Upload and process a clean synthetic resume.
- [x] Verify EICAR/malware rejection.
- [x] Verify resume extraction and user review.
- [x] Import or create a job.
- [x] Run matching and inspect its evidence.
- [x] Verify recommendations and application tracking.
- [x] Verify job failure, retry and cancellation behavior.
- [x] Confirm OpenAI usage and cost limits.

Exit criterion: a synthetic user completes the full staging journey without database intervention.

Evidence: [Session 3 integrations and full synthetic journey](Session_3_Synthetic_Journey.md).

### Session 4 - Security and DevOps hardening

- [x] Add appropriate security headers to frontend responses from CloudFront.
- [x] Reduce broad IAM permissions and document justified exceptions.
- [x] Review GitHub OIDC and CloudFormation roles.
- [x] Resolve the production ECS subnet and internal TLS design.
- [x] Configure actionable alarms for API, ECS, RDS and readiness failures.
- [x] Attach notification destinations to alarms. The operational SNS email subscription is confirmed.
- [x] Confirm AWS budget and cost alerts. The USD 100 monthly budget and three alerts are healthy, with a verified direct recipient.
- [x] Validate logs, metrics and trace correlation.
- [x] Reconfirm S3 encryption and public-access blocking.
- [x] Define object and version retention rules.

Exit criterion: the infrastructure is protected, observable and able to notify the owner of failures or unexpected costs.

Evidence: [Session 4 security and DevOps hardening](Session_4_Security_DevOps_Hardening.md). The owner confirmed the operational SNS subscription and a direct AWS Budgets recipient; an additional redundant direct recipient remains pending and is not a delivery blocker.

### Session 5 - Product and production readiness

- [x] Implement email verification.
- [x] Implement password recovery and secure reset.
- [x] Decide and configure public registration. It remains disabled by default and for production launch.
- [x] Publish a user-facing privacy notice and consent flow.
- [x] Gate OpenAI real-data processing on a separate protected production approval; no approval is inferred from synthetic staging.
- [x] Define user-data and resume deletion/retention behavior.
- [x] Review and harden untrusted PDF parsing isolation.
- [x] Define production database backups, deletion protection and availability.
- [x] Perform and document a database restore test.
- [x] Update stale project, sprint, setup and runbook documentation.
- [x] Prepare production launch and rollback checklists.

Exit criterion: ProofPath is functionally, legally and operationally ready for final validation.

Evidence: [Session 5 product and production readiness](Session_5_Product_Production_Readiness.md) and [production launch checklist](Production_Launch_Checklist.md). Commit `57b7eeb6aa77dde68d2659a00acac7f3afc207d7` passed CI run `41100350130` and staging deployment run `41102083813`; the deployed frontend asset and public smoke checks were independently verified. Real personal data and public registration remain fail-closed pending the explicit approvals listed in Section 6.

## 2. Redesign the frontend

- [x] Define the design direction, user journeys and responsive breakpoints.
- [x] Produce and approve the main-page mockups.
- [x] Implement the approved React component and style changes.
- [x] Preserve authentication, upload, matching and tracking behavior.
- [x] Validate mobile, tablet and desktop layouts.
- [x] Validate keyboard navigation, focus states, contrast and accessible labels.
- [x] Run frontend lint, tests, build and browser checks.

Exit criterion: the approved design is implemented accessibly without functional regressions.

Evidence: [Collage frontend implementation](Frontend_Collage_Implementation.md). Approved Neo-brutalist Collage integrated into the real React/API flows; local synthetic journeys and responsive checks cover 320–1440 px. External GitHub authorization, email delivery and paid-provider behavior still require staging revalidation. Section 2 completion does not close the independent accessibility, security or staging validation below.

## 3. Open the final Testing, Security and DevOps chat

- [ ] Start a dedicated chat in the Proof Path project.
- [ ] Provide this checklist and the current commit SHA as its starting context.
- [ ] Confirm the repository is clean and synchronized with GitHub.
- [ ] Treat that chat as independent final verification, not as evidence based only on earlier sprint reports.

## 4. Execute final validation in staging

- [ ] Run the complete backend, frontend and browser suites.
- [ ] Run dependency, secret and source security scans.
- [ ] Validate authentication, authorization, CSRF, cookies and rate limits.
- [ ] Validate IAM, Secrets Manager, S3, RDS, ECS and CloudFront controls.
- [ ] Run the complete synthetic product journey.
- [ ] Test accessibility and supported screen sizes.
- [ ] Test failure handling, alarms and operational recovery. Staging email receipt is owner-confirmed through AWS User Notifications. The live RDS credential rotation recovery drill remains open.
- [ ] Test database backup restoration.
- [ ] Test application rollback. The versioned staging frontend rollback passed on 2026-11-11. A production-like backend and RDS recovery drill remains pending.
- [ ] Record evidence and severity for every finding.

Exit criterion: all required tests pass and no unaccepted critical or high-severity finding remains.

## 5. Resolve final validation findings

- [ ] Fix every blocking finding.
- [ ] Repeat affected tests after each fix.
- [ ] Repeat the complete regression suite after the final fix.
- [ ] Document any accepted lower-severity risk, owner and review date.
- [ ] Commit and push the verified release candidate.

Progress 2026-11-09: the three frontend findings from staging validation section 4 were resolved. SPA navigation no longer depends on an `onClick` handler attached to a non-interactive container; the programmatically focused main content has a visible focus indicator; and internal GitHub, opportunity, tracking, requirement-review and profile controls now declare meaningful `name` and `autocomplete` behavior. Frontend lint, 13 Vitest tests, the production build and all 5 isolated Playwright journeys passed after the final change. Section 5 remains open at the project level until rollback/recovery validation is complete and any additional independent findings are resolved.

Progress 2026-11-11: [`22bea18` staging validation](Final_Staging_Validation.md) records the corrected frontend, browser checks, the timed frontend rollback and the repeated synthetic database restore. The [active `main` ruleset](https://github.com/mausalinass/ProofPath/rules/27049708) requires a PR and four CI checks. The final decision remains on hold pending an authenticated staging run, recovery/rotation follow-up and owner production approvals.

The [Phase 3 security record](Phase_3_Security_Hardening.md) tracks additional database, API and CI controls and the remaining launch blockers.

Exit criterion: a specific immutable commit is approved as the production release candidate.

## 6. Approve production launch

- [ ] Review expected AWS, domain and third-party costs.
- [ ] Confirm the production privacy and real-data decision.
- [ ] Confirm support, incident and account-recovery contacts.
- [ ] Confirm backup, rollback and maintenance responsibilities.
- [ ] Record explicit owner approval for production deployment.

## 7. Configure the final domain

- [ ] Select or purchase the domain.
- [ ] Configure Route 53 or the chosen DNS provider.
- [ ] Issue and validate the required ACM certificate.
- [ ] Attach the domain and certificate to CloudFront.
- [ ] Configure DNS records.
- [ ] Update allowed origins and production configuration.
- [ ] Update GitHub App and other external callback URLs.
- [ ] Verify secure cookies and authentication on the final domain.

Exit criterion: the final HTTPS domain resolves correctly and all integrations recognize it.

## 8. Deploy production

- [ ] Create or update the isolated production infrastructure.
- [ ] Load production secrets without exposing their values.
- [ ] Deploy the approved immutable release candidate.
- [ ] Apply database migrations safely.
- [ ] Confirm ECS, RDS, CloudFront and background Worker health.
- [ ] Keep the rollback path ready throughout deployment.

## 9. Perform post-deployment validation

- [ ] Run production smoke tests on the final domain.
- [ ] Confirm login, protected routes and account recovery.
- [ ] Run the permitted production user journey.
- [ ] Confirm logs contain no secrets or resume contents.
- [ ] Confirm alarms and notifications operate.
- [ ] Confirm cost monitoring operates.
- [ ] Observe the deployment for an agreed stability period.
- [ ] Record the production version, date and final evidence.
- [ ] Mark ProofPath v1 complete.

## Session control

When a session finishes, update this file, commit it with the implementation and report exactly:

`Terminamos la Sesion N. Seguiremos con la Sesion N+1.`

After Session 5 report:

`Terminamos las cinco sesiones. ProofPath esta listo para el rediseno visual y la validacion final.`


## Phase 7 — Progress rebranding (screen-reference checkpoint)

- [x] Capture prebrand Git tag and dedicated branch.
- [x] Centralize public brand in frontend and email runtime constants.
- [x] Update visible brand and HTML metadata without changing technical identity.
- [x] Add reproducible inventory and exact-line exception gate.
- [x] Record Spanish default, English setting, and nonblocking match decisions.
- [x] Receive and approve screen references before new UX implementation.
- [x] Complete bilingual UI and browser preference persistence with approved screens.
- [ ] Obtain explicit approval for AWS staging deployment.
- [ ] Validate deployed branding and synthetic authenticated journeys in staging.
- [ ] Resolve existing CI security dependency blocker before release approval.

See `Phase_7_Rebranding.md`. Production is not authorized.

## Approved Progress screen integration — local candidate

- [x] Receive visual, motion and logo references and approve the navigable studio.
- [x] Integrate the approved visual system and motion into React.
- [x] Wire dashboard offers, employer links, profile navigation and history to existing APIs.
- [x] Preserve upload/review/confirmation, repository selection and account controls.
- [x] Validate local frontend compilation, lint, tests and synthetic API browser journeys.
- [x] Complete bilingual catalog and English preference UI.
- [x] Validate frontend against a real isolated local API, PostgreSQL and Worker with synthetic data.
- [ ] Validate deployed changes in staging with A/B synthetic data.
- [ ] Obtain approval before any AWS deployment.

See `Progress_Frontend_Integration.md` for the exact scope and recovery procedure. This is not a production release.

## Bilingual validation — local, no AWS deployment

- [x] Spanish default and persistent English selector in Settings.
- [x] Preserve user data and API values when changing locale.
- [x] 19 frontend tests, 117 backend tests and 5 real local API browser journeys passed.
- [x] Add static ES/EN catalog gate to CI.
- [ ] Live staging/provider verification and release approval.

See `Progress_Bilingual_Validation.md` for fixtures, limitations and recovery.

## Approved studio alignment — 2026-12-09

- [x] Compare all 17 real route variants with the approved study.
- [x] Restore authentication, dashboard, offers, match, sources, resume, GitHub, profile, settings and privacy compositions.
- [x] Preserve API operations, layered motion, scroll illumination and system/browser motion preferences.
- [x] Keep Spanish default and the persistent English selector.
- [ ] Deploy and validate this candidate in AWS staging after separate approval.

See `Progress_Studio_Alignment.md`. Local verification does not close production or live-provider gates.

## Portable staging preparation — 2026-12-09

- [x] Prepare private Supabase storage adapter and optional portable account-email adapter.
- [x] Prepare current Railway IaC, Vercel proxy/SPA configuration and safe generator.
- [x] Preserve closed registration, synthetic scope, secure cookies, CSRF and antivirus.
- [x] Prepare restricted PostgreSQL logins, browser-role lockdown and synthetic A/B bootstrap.
- [ ] Confirm owner free-tier accounts/quotas, connect provider credentials and review the remote plan.
- [ ] Deploy the new staging only within approved free resources.
- [ ] Verify remote A/B journeys, OAuth, near-limit uploads, deletion, backups, alerts and email.
- [ ] Obtain separate production approval; no production promotion is authorized.

See `Portable_Staging_Migration.md`. AWS data recovery is separate from a clean synthetic staging.

## Staging data transfer preparation — 2026-12-10

- [x] Create and authenticate an encrypted local synthetic data bundle outside Git.
- [x] Restore the snapshot and decrypted dump in isolated databases and compare ownership/counts.
- [x] Preserve UUID, historical matches, identity hashes and the database key ring in the dump.
- [x] Pause processing/deletion queues in the migration profile.
- [x] Prepare explicit fresh-staging vs restored-backup import paths without overwriting existing data.
- [ ] Obtain free-provider access and solve the runtime/antivirus capacity gate.
- [ ] Import and validate the chosen synthetic dataset remotely.
- [ ] Recover/verify original AWS data only if a permitted backup becomes available; no AWS reactivation authorized.

See `Staging_Data_Migration.md`. Preparation is not a hosted migration or a production release.
