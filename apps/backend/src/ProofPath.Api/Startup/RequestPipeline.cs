using System.Diagnostics;
using Microsoft.AspNetCore.Antiforgery;
using Microsoft.AspNetCore.HttpOverrides;
using ProofPath.Api.Endpoints;
using ProofPath.Infrastructure;

namespace ProofPath.Api.Startup;

internal static class RequestPipeline
{
    /// <summary>Restores the client address and scheme reported by the hosting proxy.</summary>
    public static void UseProxyHeaders(this WebApplication app, IConfiguration configuration)
    {
        var forwardedHeaders = new ForwardedHeadersOptions
        {
            ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto,
            ForwardedProtoHeaderName = PortableHostingProfile.IsEnabled(configuration)
                ? "X-Forwarded-Proto" : "CloudFront-Forwarded-Proto",
            ForwardLimit = 2
        };
        // AWS ingress is restricted by security group. Portable ingress must overwrite forwarded headers;
        // Codespaces exposes only its local nginx gateway, never the API port. Verify cookies/spoofing in QA.
        forwardedHeaders.KnownIPNetworks.Clear();
        forwardedHeaders.KnownProxies.Clear();
        app.UseForwardedHeaders(forwardedHeaders);
    }

    /// <summary>Adds security and trace headers to every response and logs its outcome without paths or user data.</summary>
    public static void UseResponseHardening(this WebApplication app) => app.Use(async (context, next) =>
    {
        var started = Stopwatch.GetTimestamp();
        context.Response.Headers["X-Content-Type-Options"] = "nosniff";
        context.Response.Headers["Referrer-Policy"] = "no-referrer";
        context.Response.Headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()";
        context.Response.Headers["Content-Security-Policy"] = "default-src 'none'; frame-ancestors 'none'";
        context.Response.Headers["X-Trace-Id"] = Activity.Current?.TraceId.ToString() ?? context.TraceIdentifier;
        if (context.Request.Path.StartsWithSegments("/api")) context.Response.Headers.CacheControl = "no-store";
        await next(context);
        var logger = context.RequestServices.GetRequiredService<ILoggerFactory>().CreateLogger("ProofPath.Request");
        var traceId = Activity.Current?.TraceId.ToString() ?? context.TraceIdentifier;
        if (context.Request.Path.Equals("/health/ready", StringComparison.OrdinalIgnoreCase) && context.Response.StatusCode != StatusCodes.Status200OK)
            logger.LogWarning("Readiness check failed status={StatusCode} trace={TraceId}", context.Response.StatusCode, traceId);
        logger.LogInformation("HTTP {Method} completed {StatusCode} in {ElapsedMs}ms trace={TraceId}", LoggedMethod(context.Request.Method), context.Response.StatusCode,
            Stopwatch.GetElapsedTime(started).TotalMilliseconds, traceId);
    });

    /// <summary>Returns a known method name for the log; the client controls this value, so any other text becomes OTHER.</summary>
    private static string LoggedMethod(string method) => method.ToUpperInvariant() switch
    {
        "GET" => "GET", "HEAD" => "HEAD", "OPTIONS" => "OPTIONS", "POST" => "POST",
        "PUT" => "PUT", "PATCH" => "PATCH", "DELETE" => "DELETE", _ => "OTHER"
    };

    /// <summary>Redirects hosted traffic to HTTPS, except health probes that reach a portable host over plain HTTP.</summary>
    public static void UseHostedHttps(this WebApplication app, IConfiguration configuration)
    {
        if (app.Environment.IsLocal()) return;
        app.UseWhen(context => !(PortableHostingProfile.IsEnabled(configuration)
            && context.Request.Path.StartsWithSegments("/health")), branch => branch.UseHttpsRedirection());
    }

    /// <summary>Rejects API writes that lack a valid antiforgery token.</summary>
    public static void UseAntiforgeryValidation(this WebApplication app) => app.Use(async (context, next) =>
    {
        if (context.Request.Path.StartsWithSegments("/api") && !HttpMethods.IsGet(context.Request.Method) && !HttpMethods.IsHead(context.Request.Method) && !HttpMethods.IsOptions(context.Request.Method))
        {
            try { await context.RequestServices.GetRequiredService<IAntiforgery>().ValidateRequestAsync(context); }
            catch (AntiforgeryValidationException)
            {
                await EndpointSupport.CodedProblem("CSRF_INVALID", "Refresh the form and retry.", 400).ExecuteAsync(context);
                return;
            }
        }
        await next(context);
    });
}
