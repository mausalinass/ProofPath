using Microsoft.AspNetCore.Antiforgery;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.EntityFrameworkCore;
using OpenTelemetry.Metrics;
using OpenTelemetry.Resources;
using OpenTelemetry.Trace;
using ProofPath.Api.Endpoints;
using ProofPath.Api.Production;
using ProofPath.Api.Startup;
using ProofPath.Application.Analysis;
using ProofPath.Application.Candidates;
using ProofPath.Infrastructure.GitHub;
using ProofPath.Infrastructure.Jobs;
using ProofPath.Infrastructure.Matching;
using ProofPath.Infrastructure.Persistence;
using ProofPath.Infrastructure.Recommendations;
using ProofPath.Infrastructure.Resumes;

var builder = WebApplication.CreateBuilder(args);
ProductionConfiguration.Validate(builder.Configuration, builder.Environment);
builder.WebHost.ConfigureKestrel(options => options.AddServerHeader = false);
if (ProofPath.Infrastructure.PortableStagingProfile.IsEnabled(builder.Configuration))
    builder.Services.AddHttpsRedirection(options => options.HttpsPort = 443);

// Data access, encrypted session keys and telemetry.
builder.Services.AddHttpContextAccessor();
builder.Services.AddScoped<DatabaseTenantContext>();
builder.Services.AddDbContext<ProofPathDbContext>((services, options) =>
    options.UseNpgsql(DatabaseConfiguration.Resolve(builder.Configuration))
        .AddInterceptors(services.GetRequiredService<DatabaseTenantContext>()));
builder.Services.AddHealthChecks().AddDbContextCheck<ProofPathDbContext>("postgres");
var keyProtection = builder.Services.AddDataProtection()
    .SetApplicationName("ProofPath")
    .PersistKeysToDbContext<ProofPathDbContext>();
KeyRingProtection.Configure(keyProtection, builder.Configuration);
builder.Services.AddOpenTelemetry()
    .ConfigureResource(resource => resource.AddService("proofpath-api"))
    .WithMetrics(metrics => metrics.AddAspNetCoreInstrumentation().AddHttpClientInstrumentation().AddRuntimeInstrumentation())
    .WithTracing(tracing => tracing.AddAspNetCoreInstrumentation(options => options.Filter = context => !context.Request.Path.StartsWithSegments("/health")).AddHttpClientInstrumentation());
if (builder.Configuration.GetValue<bool>("Observability:OtlpEnabled"))
{
    builder.Services.ConfigureOpenTelemetryMeterProvider(metrics => metrics.AddOtlpExporter());
    builder.Services.ConfigureOpenTelemetryTracerProvider(tracing => tracing.AddOtlpExporter());
}

// Accounts, sessions and request protection.
builder.AddAccountIdentity();
builder.AddAccountEmail();
builder.AddSessionCookies();
builder.AddFormProtection();
builder.Services.AddSingleton(TimeProvider.System);
builder.Services.AddSingleton<AbuseAdmission>();
builder.Services.AddCors(options => options.AddPolicy("Frontend", policy =>
{
    var origins = builder.Configuration.GetSection("Frontend:Origins").Get<string[]>() ?? (builder.Environment.IsLocal() ? ["http://localhost:5173"] : []);
    if (origins.Length == 0 || origins.Any(origin => origin == "*")) throw new InvalidOperationException("Configure explicit Frontend:Origins.");
    policy.WithOrigins(origins).AllowAnyHeader().AllowAnyMethod().AllowCredentials();
}));

// API behaviour and product modules.
builder.Services.AddProblemDetails();
builder.Services.ConfigureHttpJsonOptions(options =>
{
    options.SerializerOptions.Converters.Add(new System.Text.Json.Serialization.JsonStringEnumConverter());
    options.SerializerOptions.UnmappedMemberHandling = System.Text.Json.Serialization.JsonUnmappedMemberHandling.Disallow;
});
builder.Services.AddOpenApi();
builder.Services.AddScoped<ICandidateProfileStore, CandidateProfileStore>();
builder.Services.AddScoped<CandidateProfileService>();
builder.Services.AddScoped<CandidateHistory>();
builder.Services.AddScoped<IAnalysisQueue, PostgresAnalysisQueue>();
builder.Services.AddResumeModule(builder.Configuration, builder.Environment.EnvironmentName, builder.Environment.ContentRootPath);
builder.Services.AddGitHubModule(builder.Configuration);
builder.Services.AddJobModule(builder.Configuration);
builder.Services.AddMatchingModule();
builder.Services.AddRecommendationModule();

var app = builder.Build();
if (await MaintenanceCommands.TryRunAsync(app, builder.Configuration, args)) return;

// Middleware order is part of the security model. Do not reorder.
if (app.Environment.IsDevelopment()) app.MapOpenApi();
if (!app.Environment.IsLocal()) app.UseHsts();
app.UseProxyHeaders(builder.Configuration);
app.UseExceptionHandler();
app.UseResponseHardening();
app.UseCors("Frontend");
app.UseHostedHttps(builder.Configuration);
app.UseAuthentication();
app.UseAuthorization();
app.UseRateLimiter();
app.UseAntiforgeryValidation();
if (builder.Configuration.GetValue<bool?>("Security:AbuseProtectionEnabled") ?? !app.Environment.IsLocal())
    app.UseMiddleware<AbuseProtection>();

app.MapGet("/api/v1/auth/csrf", (HttpContext context, IAntiforgery antiforgery) =>
{
    context.Response.Headers.CacheControl = "no-store";
    return Results.Ok(new { token = antiforgery.GetAndStoreTokens(context).RequestToken });
});
app.MapHealthChecks("/health/live", HealthResponse.Live);
app.MapHealthChecks("/health/ready", HealthResponse.Ready);
app.MapHealthChecks("/health", HealthResponse.Ready);
app.MapAuthEndpoints();
app.MapAuthEndpoints("/api/v1/auth");
app.MapCandidateEndpoints();
app.MapHistoryEndpoints();
app.MapAnalysisEndpoints();
app.MapResumeEndpoints();
app.MapGitHubEndpoints();
app.MapJobEndpoints();
app.MapMatchingEndpoints();
app.MapRecommendationEndpoints();
app.Run();

public partial class Program { }
