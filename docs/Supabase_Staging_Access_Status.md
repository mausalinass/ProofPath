# Supabase staging access — 2026-12-10

Project: `progress-staging`, reference `mwpnhippwihxdkggdlko`, organization `progress-staging`, Free, Oregon. The provider labels its default branch `main PRODUCTION`; this is the dedicated Progress staging project, not a Progress production release.

## Observed and applied through the owner's SQL Editor

- Before changes: public application tables, runtime roles and storage buckets were all absent. No application data was imported.
- Revoked all privileges on schema `public` from `PUBLIC`, `anon`, `authenticated` and `service_role`. Supabase-managed schemas such as `storage` and `auth` were not modified.
- Revoked default privileges on future tables, sequences and functions created by `postgres` in `public` from those same roles. Defaults are owner-specific; migrations using another owner require a separate review.
- Created `proofpath_api_runtime`, `proofpath_worker_runtime`, `progress_api` and `progress_worker` as **NOLOGIN**, without superuser, database/role creation, replication or RLS bypass privileges. No memberships, object grants or passwords were assigned.
- Verification: all seven named roles (`anon`, `authenticated`, `service_role` plus the four runtime roles) reported `public_usage=false`, `public_create=false`, zero inherited roles and zero matching future-object grants for the `postgres` defaults. The four runtime roles reported all inspected administrative flags and `rolcanlogin=false`.

## Structure and restricted permissions completed after owner confirmation

- Generated the schema from the repository's EF migration assembly and rehearsed it on an isolated disposable PostgreSQL 18 container. Applied all 16 migrations and security rules as one guarded transaction through Supabase SQL Editor. The guard required an empty public schema and disabled, non-administrative backend users. This was the **fresh structure** path; the local snapshot and AWS data were not imported.
- Supabase returned 16 migrations, latest `20261112011651_VerifyGitHubInstallationOwnership`, and 37 public tables. All 37 have RLS enabled. The only populated application data is migration-supplied skill/alias/scoring reference data; no persisted test accounts were created.
- The applied transaction is preserved locally at `C:\Users\mausa\AppData\Local\Temp\progress-supabase-schema-review\staging-schema-permissions.sql`, SHA-256 `FCFC123186C9D56024090C793971124E0ADB7074E811275BE626FCA50A6EDF9E`. It contains no credentials and must not be rerun against this now-populated schema.
- Applied the runtime ownership policies, table-specific API/Worker grants and browser-role lockdown. Added server-only RLS policies for Identity, key storage, shared catalogs and the deletion queue, so automatic Supabase RLS does not block those permitted server operations. Reusable supplemental rules are in `infra/portable/supabase-runtime-rls.sql`.
- `progress_api` inherits only `proofpath_api_runtime`; `progress_worker` inherits only `proofpath_worker_runtime`. Neither owns tables, bypasses RLS, creates databases/roles or has superuser privileges. Both remain **NOLOGIN**, with no passwords entered.
- Remote catalog verification: zero public/browser/service-role table grants and zero policies targeting those roles in public. Supabase-managed auth/storage schemas were not changed.

## Database-level isolation test performed in Supabase

A transaction created two synthetic user/profile/job sets, switched into the restricted backend roles, asserted behavior, then rolled back all test data and temporary role-switch permissions. Supabase initially refused the owner's role switch; for the successful test the existing owner admin membership received SET permission only within the transaction. Rollback restored its original settings.

Verified: no candidate context sees zero profiles/jobs; A and B each see their own profile/job; an update to the other user's job affects zero rows; inserting a job for the other profile is rejected; clearing context removes visibility; Worker can read job resources but cannot SELECT Identity users or DataProtectionKeys. Result: `PASS`, zero persisted test users, zero persistent temporary role-switch grants.

This proves these SQL controls under SET ROLE. It does **not** prove password authentication, TLS/pooler behavior, HTTP endpoint isolation, resume processing or complete hosted A/B journeys.

## Stopped at private credential entry

The owner must set distinct strong passwords for `progress_api` and `progress_worker`, store them privately, and enable their LOGIN capability. The dashboard path is Database > Roles: expand the specific progress user, enable only “User can login”, save, then its actions menu offers “Reset password”. All administrative/bypass/replication switches must remain off. Do not change passwords or capabilities of `postgres`, Supabase-managed roles or the two `proofpath_*_runtime` group roles. Prefer interactive psql `\password` when a suitable private client connection is available; do not place passwords in saved SQL snippets or chat.

After the owner returns: verify LOGIN flags without reading passwords, configure separate server-only connections with verified TLS and the direct/session pooler, and run authenticated runtime and A/B checks. No hosted backend, Worker, Vercel deployment, paid plan, storage bucket or production change was made. Passwords, connection strings and API keys are intentionally absent from this report.

## Follow-up verification after the owner configured passwords

Both backend roles now report LOGIN=true. Catalog checks still show only their respective runtime memberships, no table ownership, no superuser/CREATE ROLE/CREATE DATABASE/replication/BYPASSRLS capability, zero browser grants, and RLS enabled on all 37 public tables. Worker still cannot read AspNetUsers/DataProtectionKeys; API cannot insert migration history.

No Supabase runtime credentials were present in the existing API user-secrets configuration, process environment or root `.env` settings. Passwords created in the Supabase dashboard are not automatically copied to the backend. No attempt was made to extract stored password hashes or recover a password from the dashboard.

The exact session endpoint was read from the Connect panel: `aws-0-us-west-2.pooler.supabase.com:5432`, custom usernames `progress_api.mwpnhippwihxdkggdlko` and `progress_worker.mwpnhippwihxdkggdlko`. Initial OS trust verification rejected the Supabase CA. Downloaded the public CA from the exact HTTPS URL exposed in Database Settings; SHA-256 `700723581420DD1AC98FD7E9AC529F0EF210EADCAF87FC868A3AD7D114C2F3B7`. It is stored outside the repository at `%LOCALAPPDATA%\Progress\StagingAccess\prod-ca-2021.crt`. Trust is scoped to the connection; the machine trust store was not modified.

Enabled “Enforce SSL on incoming connections” on this dedicated staging project and observed the enabled state. A password-free PostgreSQL SSLRequest/TLS probe then verified the chain and hostname with that CA using TLS 1.3. Revocation lookup is not enabled (matching Npgsql's default); chain and hostname validation are enforced. This is **not** password authentication or backend readiness. Sanitized TLS evidence: `%LOCALAPPDATA%\Progress\StagingAccess\tls-verification.json`.

`scripts/verify-supabase-runtime.ps1` prepares a private interactive check. It prompts for both existing passwords with Read-Host -AsSecureString, passes them only over redirected stdin to `tools/Progress.StagingDbProbe`, and does not save credentials or change the existing backend configuration. The probe is fixed to this staging endpoint/project and the reviewed CA hash, uses the backend's DatabaseConfiguration/ProofPathDbContext and Npgsql with VerifyFull, and performs read-only SQL/EF checks for each authenticated role, required denials and pooled-connection context reset. Only a sanitized report is written to `%LOCALAPPDATA%\Progress\StagingAccess\backend-verification.json`. HTTP login/A/B journeys and hosted backend/Worker processing remain separate pending checks. The launcher compiled, its syntax was checked and empty credential input was rejected before any authentication attempt; actual password tests await the owner's private input.

The known moderate Identity dependency advisory GHSA-47j5-f64q-w7xc was also reported during this tool's build. It was not suppressed or resolved in this connection-verification task and remains a pre-hosting gate.

## Authenticated connection report reviewed — 2026-12-10

The owner completed private password entry. The report at `%LOCALAPPDATA%\Progress\StagingAccess\backend-verification.json`, started at `2026-12-10T15:08:55.5204662-05:00`, returned `passed`, `databaseAuthenticationTested=true`, `credentialsSaved=false`, `httpJourneyTested=false`, and no error. Reviewed all 19 expected assertions individually: 12 API and 7 Worker assertions were true.

- Both actual role passwords authenticated through the fixed session pooler using Npgsql with VerifyFull and the official CA, with only the expected role membership and no administrative/ownership privileges. All 37 tables retained RLS.
- The API's EF context could read the shared skills catalog, returned zero private profiles/repos/resumes/jobs/matches without candidate context, could not read migration history, and cleared tenant context on connection-pool reuse.
- The Worker's EF context could read the analysis queue without consuming it. Attempts to SELECT Identity users or DataProtectionKeys were denied.
- This successful run was read-only and did not save credentials or replace the application's existing runtime configuration. No backend hosting was deployed or paid plan contracted; production was untouched.

The database connection and these restricted-role controls are now verified. Remaining distinct gates: configure persistent secrets in the chosen backend host through a private channel, deploy API/Worker/antivirus within the authorized cost limit, and test HTTP login/A/B journeys and actual queue processing. The previous rollback-based synthetic A/B SQL test remains separate evidence, not an authenticated HTTP test.

## Private resume storage prepared — 2026-12-10

Created `progress-staging-resumes` in the same Free staging project through Storage. Public bucket=false, exact size limit=10,485,760 bytes, object versioning=off. SQL catalog verification returned zero objects and no policies on storage.objects/storage.buckets. No anonymous/authenticated upload or read policies were granted. MIME restrictions at bucket level remain unset; the existing backend must enforce content/type/size and antivirus validation before use. This is bucket configuration only, not an upload/download/delete test through the backend.

Supabase is not yet fully accepted for the complete application: its server-only storage key has not been configured in a hosted runtime, adapter roundtrips and document processing have not run remotely, and backup/recovery operations remain pending. The base PostgreSQL connection and restricted-role checks are already passed independently.
