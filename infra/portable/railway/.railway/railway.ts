import { defineRailway, github, image, project, service } from 'railway/iac';

export default defineRailway(ctx => {
  if (ctx.environment !== 'staging') throw new Error('Select only the dedicated staging environment.');
  if (ctx.command !== 'plan') throw new Error('Preparation permits plan only. Review the free quota and obtain approval before enabling apply.');
  const common = {
    Deployment__Platform: 'Railway', Deployment__EnvironmentName: 'staging', Deployment__SyntheticDataOnly: 'true',
    DOTNET_ENVIRONMENT: 'Staging', ASPNETCORE_ENVIRONMENT: 'Staging',
    Storage__Provider: 'Supabase', Storage__Bucket: 'progress-staging-resumes',
    Storage__SupabaseUrl: ctx.shared.PROGRESS_SUPABASE_URL,
    Storage__SupabaseServiceKey: ctx.shared.PROGRESS_STORAGE_KEY,
    Storage__FileSecurityReviewed: ctx.shared.PROGRESS_STORAGE_REVIEWED,
    FileSecurity__Provider: 'ClamAV', FileSecurity__ClamAvHost: 'clamav.railway.internal', FileSecurity__ClamAvPort: '3310',
    OpenAI__ApiKey: ctx.shared.PROGRESS_OPENAI_KEY, OpenAI__Model: 'gpt-6-luna', OpenAI__ReasoningEffort: 'medium',
    OpenAI__PrivacyReviewed: ctx.shared.PROGRESS_AI_REVIEWED, OpenAI__RealDataProcessingApproved: 'false',
    GitHub__AppId: ctx.shared.PROGRESS_GITHUB_APP_ID, GitHub__AppSlug: ctx.shared.PROGRESS_GITHUB_APP_SLUG,
    GitHub__ClientId: ctx.shared.PROGRESS_GITHUB_CLIENT_ID, GitHub__ClientSecret: ctx.shared.PROGRESS_GITHUB_CLIENT_SECRET,
    GitHub__PrivateKeyPem: ctx.shared.PROGRESS_GITHUB_PRIVATE_KEY,
    Frontend__Origins__0: ctx.shared.PROGRESS_FRONTEND_ORIGIN, Frontend__PublicUrl: ctx.shared.PROGRESS_FRONTEND_ORIGIN,
    Auth__RegistrationEnabled: 'false', Auth__RequireConfirmedEmail: 'false', Auth__RequirePrivacyConsent: 'true',
    Privacy__CurrentVersion: '2026-10-30', Email__Enabled: 'false', Email__Provider: 'Resend',
    Observability__OtlpEnabled: 'false',
    Analysis__ProcessingEnabled: 'false',
    Logging__LogLevel__Microsoft: 'Warning'
  };
  const source = github('mausalinass/ProofPath', { branch: 'staging-portable-preparation' });
  const api = service('api', {
    source, healthcheck: '/health/ready', healthcheckTimeout: 300, replicas: 1,
    env: { ...common, PORT: '8080', RAILWAY_DOCKERFILE_PATH: 'apps/backend/Dockerfile.api',
      ConnectionStrings__DefaultConnection: ctx.shared.PROGRESS_API_DB }
  });
  const worker = service('worker', {
    source, replicas: 1,
    env: { ...common, RAILWAY_DOCKERFILE_PATH: 'apps/backend/Dockerfile.worker',
      ConnectionStrings__DefaultConnection: ctx.shared.PROGRESS_WORKER_DB }
  });
  // No public domain, no database, no paid volume and no automatic image upgrades.
  const clamav = service('clamav', { source: image('clamav/clamav:stable'), replicas: 1 });
  return project('progress-staging', { resources: [api, worker, clamav] });
});
