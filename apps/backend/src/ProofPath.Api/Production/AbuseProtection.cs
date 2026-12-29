using System.Net;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;

namespace ProofPath.Api.Production;

// Local, bounded admission control for the current single API instance. It does
// not claim to identify a human. Public registration remains a separate gate.
public sealed class AbuseAdmission(TimeProvider clock)
{
    private sealed record Window(DateTimeOffset Expires, int Count);
    private readonly Dictionary<string, Window> windows = [];
    private readonly object gate = new();
    private const int Capacity = 4096;

    /// <summary>Counts an operation for an identity within a period; returns false, with the wait in seconds, once over the limit.</summary>
    public bool TryEnter(string operation, string identity, int limit, TimeSpan period, out int retryAfter)
    {
        var key = operation + ":" + Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(identity.Trim().ToUpperInvariant())));
        lock (gate)
        {
            var now = clock.GetUtcNow();
            foreach (var expired in windows.Where(item => item.Value.Expires <= now).Select(item => item.Key).ToArray()) windows.Remove(expired);
            retryAfter = Math.Max(1, (int)Math.Ceiling(period.TotalSeconds));
            if (windows.TryGetValue(key, out var window))
            {
                retryAfter = Math.Max(1, (int)Math.Ceiling((window.Expires - now).TotalSeconds));
                if (window.Count >= limit) return false;
                windows[key] = window with { Count = window.Count + 1 };
                return true;
            }
            if (windows.Count >= Capacity) return false;
            windows[key] = new Window(now + period, 1);
            return true;
        }
    }
}

public sealed class AbuseProtection(RequestDelegate next)
{
    private static readonly SemaphoreSlim AuthenticationSlots = new(8, 8);
    private static readonly string[] AuthenticationActions = ["login", "register", "forgot-password", "reset-password", "confirm-email", "resend-verification"];

    /// <summary>Applies the global, address, account and work limits before the request reaches its endpoint.</summary>
    public async Task InvokeAsync(HttpContext context, AbuseAdmission admission)
    {
        var path = context.Request.Path.Value?.TrimEnd('/').ToLowerInvariant() ?? "";
        var operation = path.Split('/').LastOrDefault() ?? "";
        var auth = HttpMethods.IsPost(context.Request.Method) &&
            (path.StartsWith("/api/v1/auth/", StringComparison.Ordinal) || path.StartsWith("/api/auth/", StringComparison.Ordinal)) &&
            AuthenticationActions.Contains(operation);
        var write = context.User.Identity?.IsAuthenticated == true &&
            (HttpMethods.IsPost(context.Request.Method) || HttpMethods.IsPut(context.Request.Method));
        var expensive = write && IsExpensive(path, operation);
        var light = write && !expensive && path.StartsWith("/api/v1/jobs/", StringComparison.Ordinal);
        if (!auth && !expensive && !light) { await next(context); return; }

        // Personal limits run first, so one source cannot use up a shared ceiling.
        // Sign-in and signed-in work have separate ceilings, so neither can block the other.
        int retry;
        if (!auth)
        {
            var user = context.User.FindFirstValue(ClaimTypes.NameIdentifier)!;
            if (!admission.TryEnter(expensive ? "work" : "write", user, expensive ? 24 : 300, TimeSpan.FromHours(1), out retry) ||
                !admission.TryEnter("global", expensive ? "work" : "write", expensive ? 120 : 600, TimeSpan.FromMinutes(1), out retry))
            { await Reject(context, retry); return; }
            await next(context); return;
        }
        // The shared ceiling also bounds distributed requests before password hashing.
        if (!admission.TryEnter("ip", context.Connection.RemoteIpAddress?.ToString() ?? "unknown", 20, TimeSpan.FromMinutes(1), out retry) ||
            !admission.TryEnter("global", "auth", 120, TimeSpan.FromMinutes(1), out retry))
        { await Reject(context, retry); return; }
        if (context.Request.ContentLength > 64 * 1024)
        { await Results.Problem("Invalid request.", statusCode: 400).ExecuteAsync(context); return; }
        // Never use untrusted forwarding headers or store/log an email address.
        context.Request.EnableBuffering(64 * 1024, 64 * 1024);
        try
        {
            using var body = await JsonDocument.ParseAsync(context.Request.Body, cancellationToken: context.RequestAborted);
            var email = body.RootElement.ValueKind == JsonValueKind.Object
                ? body.RootElement.EnumerateObject().LastOrDefault(property => property.Name.Equals("email", StringComparison.OrdinalIgnoreCase)).Value
                : default;
            if (
                email.ValueKind == JsonValueKind.String && email.GetString() is { Length: > 0 and <= 256 } identity)
            {
                var limit = operation is "forgot-password" or "resend-verification" ? 3 : 8;
                if (!admission.TryEnter(operation, identity, limit, TimeSpan.FromMinutes(15), out retry)) { await Reject(context, retry); return; }
            }
        }
        catch (Exception error) when (error is JsonException or IOException)
        {
            await Results.Problem("Invalid request.", statusCode: 400).ExecuteAsync(context); return;
        }
        finally { context.Request.Body.Position = 0; }
        if (!await AuthenticationSlots.WaitAsync(0, context.RequestAborted)) { await Reject(context, 1); return; }
        try { await next(context); }
        finally { AuthenticationSlots.Release(); }
    }

    /// <summary>Tells whether a signed-in write starts an analysis or a match calculation.</summary>
    private static bool IsExpensive(string path, string operation)
    {
        if (path is "/api/v1/resumes" or "/api/v1/github/scans" or "/api/v1/jobs") return true;
        if (path.StartsWith("/api/v1/analysis-jobs/", StringComparison.Ordinal)) return operation == "retry";
        return path.StartsWith("/api/v1/jobs/", StringComparison.Ordinal) &&
            (operation is "matches" or "rescan" || Guid.TryParse(operation, out _) && path.Count(character => character == '/') == 4);
    }

    /// <summary>Answers 429 with the seconds to wait.</summary>
    private static Task Reject(HttpContext context, int seconds)
    {
        context.Response.Headers.RetryAfter = seconds.ToString(System.Globalization.CultureInfo.InvariantCulture);
        context.Response.Headers.CacheControl = "no-store";
        return Results.Problem("Too many requests. Please wait and try again.", statusCode: (int)HttpStatusCode.TooManyRequests,
            extensions: new Dictionary<string, object?> { ["code"] = "ABUSE_LIMITED" }).ExecuteAsync(context);
    }
}
