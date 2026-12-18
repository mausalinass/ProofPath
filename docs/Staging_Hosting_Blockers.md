# Staging deployment review — 2026-12-10

Scope: free plans only, synthetic data only, no production. No Vercel/Railway project, deployment, subscription or payment was created during this review.

## Completed independently of hosting

- Supabase Free application schema and API/Worker role grants are installed.
- Nineteen authenticated database checks passed using the real backend data layer, with verified TLS, no persisted credentials, no schema changes or queue consumption.
- Private resume bucket created with a 10 MiB cap, no object versioning, no storage access policies and no objects. Remote adapter roundtrips remain pending.

## Blocking conditions

1. The prepared architecture runs API, Worker and ClamAV as three Railway services. Railway Free currently limits each service to 0.5 GB RAM and provides $1 of resource usage per month. ClamAV's official standard-signature Docker guidance requires at least 3 GiB and reports over 1.2 GiB for the engine alone. This architecture cannot be accepted as a fully functional Free deployment. The one-time trial is not permanent free hosting, and upload validation must not bypass antivirus to fit the quota.
2. The Vercel dashboard redirected to login, and Railway displayed its login dialog. No account-specific quotas, existing plans or project settings could be inspected. Login would not resolve the memory blocker by itself, so no manual authentication was requested during this review.
3. Backend passwords were used only for the read-only database probe and were not saved. Permanent runtime connections, official CA file, storage secret, OpenAI/GitHub credentials and new OAuth callbacks still require private configuration after choosing a viable runtime.
4. The dependency advisory recorded in the migration status remains a pre-hosting gate. Worker processing remains paused until review and an explicit synthetic processing check.

## Deployment and QA status

The Vercel proxy generator requires an actual assigned HTTPS staging Railway API origin. No origin was fabricated and no disconnected frontend was published. No A/B HTTP journeys were executed or reported as passed. New staging application accounts A/B have not been seeded; the successful temporary database isolation fixtures were rolled back.

The next architecture decision must provide sufficient memory for malware scanning within the owner's zero-payment limit, or use an explicitly temporary local QA environment. Changing that placement requires reviewing private connectivity and availability before changing the deployment plan. No paid plan or weaker security is authorized.

Sources checked for this review: [Railway Free](https://docs.railway.com/pricing/free-plan), [Railway plan limits](https://docs.railway.com/pricing/plans), [ClamAV Docker requirements](https://docs.clamav.net/manual/Installing/Docker.html).

## Codespaces preparation follow-up — 2026-12-10

The owner selected temporary GitHub Codespaces staging with Supabase retained. `.devcontainer` and `infra/codespaces` prepare a 2-core/8 GiB environment with private port 8080, same-origin frontend/API gateway, internal Worker/ClamAV, verified Supabase TLS and separate database logins. No automatic migrations, imports, public registration or real-data processing. Worker remains paused until the explicit synthetic-processing command. See `Codespaces_Staging.md` for secrets and private-entry steps.

Observed in the owner's mausalinass GitHub account: GitHub Free, no Codespaces usage returned for the current month, existing Codespaces budget $0 with additional usage blocked. No billing setting or payment method changed. The create form offers US East and 2-core. Actual capacity/storage consumption must be checked in the created environment; this is temporary QA, not 24/7 hosting.

The previous .NET advisory was resolved with 10.0.16 packages and verified 10.0.16 API/Worker runtime images pinned by digest. NuGet audit returned zero affected packages. Frontend npm audit found cross-spawn and minimatch/toolchain advisories; compatible lockfile updates without force or major upgrades resolved them (npm audit: zero vulnerabilities). Local backend tests: 144 passed; private configuration tests: 7 passed; Compose role/port configuration passed; frontend build passed; real nginx gateway with a synthetic upstream passed foreign-Host and forwarded-header spoofing checks. These are local checks, not remote authenticated A/B journeys.

Cloud credentials, storage roundtrips, real synthetic OAuth A/B and Worker completions remain pending private configuration and subsequent acceptance tests. No AWS or production resource was modified.
