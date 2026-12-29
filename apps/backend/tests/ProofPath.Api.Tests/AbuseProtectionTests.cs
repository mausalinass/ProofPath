using System.Net;
using System.Security.Claims;
using System.Text;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.DependencyInjection;
using ProofPath.Api.Production;

namespace ProofPath.Api.Tests;

public sealed class AbuseProtectionTests
{
    private sealed class Clock : TimeProvider
    {
        public DateTimeOffset Now = DateTimeOffset.UtcNow;
        public override DateTimeOffset GetUtcNow() => Now;
    }
    private static DefaultHttpContext Context(string path, string body, string ip = "127.0.0.1")
    {
        var context = new DefaultHttpContext();
        var services = new ServiceCollection(); services.AddLogging(); services.AddProblemDetails();
        context.RequestServices = services.BuildServiceProvider();
        context.Request.Path = path; context.Request.Method = "POST";
        context.Request.Body = new MemoryStream(Encoding.UTF8.GetBytes(body));
        context.Response.Body = new MemoryStream(); context.Connection.RemoteIpAddress = IPAddress.Parse(ip);
        return context;
    }

    [Fact]
    public async Task RecoveryLimitsAreIndependentOfAccountExistenceAndSharedByLegacyRouteAndCase()
    {
        var clock = new Clock(); var admission = new AbuseAdmission(clock);
        var middleware = new AbuseProtection(context => { context.Response.StatusCode = 202; return Task.CompletedTask; });
        foreach (var email in new[] { "existing@example.test", "unknown@example.test" })
        {
            for (var i = 0; i < 4; i++)
            {
                var context = Context(i % 2 == 0 ? "/api/v1/auth/forgot-password" : "/API/AUTH/FORGOT-PASSWORD", "{\"" + (i == 3 ? "Email" : "email") + "\":\"" + (i == 3 ? email.ToUpperInvariant() : email) + "\"}");
                await middleware.InvokeAsync(context, admission);
                Assert.Equal(i < 3 ? 202 : 429, context.Response.StatusCode);
                if (i == 3) Assert.Equal("900", context.Response.Headers.RetryAfter);
            }
        }
        clock.Now += TimeSpan.FromMinutes(16);
        var recovered = Context("/api/v1/auth/forgot-password", "{\"email\":\"existing@example.test\"}");
        await middleware.InvokeAsync(recovered, admission); Assert.Equal(202, recovered.Response.StatusCode);
    }

    [Fact]
    public async Task WorkQuotaUsesAuthenticatedIdentityAndLeavesReadOnlyEndpointsAvailable()
    {
        var admission = new AbuseAdmission(TimeProvider.System);
        var middleware = new AbuseProtection(_ => Task.CompletedTask);
        for (var i = 0; i < 25; i++)
        {
            var context = Context("/api/v1/github/scans", "{}");
            context.User = new ClaimsPrincipal(new ClaimsIdentity([new Claim(ClaimTypes.NameIdentifier, "synthetic-a")], "test"));
            await middleware.InvokeAsync(context, admission); Assert.Equal(i < 24 ? 200 : 429, context.Response.StatusCode);
        }
        var read = Context("/api/v1/profile", "{}"); read.Request.Method = "GET";
        await middleware.InvokeAsync(read, admission); Assert.Equal(200, read.Response.StatusCode);
    }

    [Fact]
    public async Task EverydayWritesDoNotUseUpTheAnalysisQuota()
    {
        var admission = new AbuseAdmission(TimeProvider.System);
        var middleware = new AbuseProtection(_ => Task.CompletedTask);
        var job = "/api/v1/jobs/" + Guid.NewGuid();
        async Task<int> Send(string path, string method)
        {
            var context = Context(path, "{}"); context.Request.Method = method;
            context.User = new ClaimsPrincipal(new ClaimsIdentity([new Claim(ClaimTypes.NameIdentifier, "synthetic-a")], "test"));
            await middleware.InvokeAsync(context, admission); return context.Response.StatusCode;
        }
        for (var i = 0; i < 300; i++) Assert.Equal(200, await Send(job + "/tracking", "PUT"));
        Assert.Equal(429, await Send(job + "/confirm", "POST"));
        foreach (var (path, method) in new[] { (job, "PUT"), (job + "/matches/", "POST"), (job + "/rescan", "POST"), ("/api/v1/jobs/", "POST"),
            ("/api/v1/resumes/", "POST"), ("/api/v1/analysis-jobs/" + Guid.NewGuid() + "/retry", "POST") })
            for (var i = 0; i < 4; i++) Assert.Equal(200, await Send(path, method));
        Assert.Equal(429, await Send(job + "/rescan", "POST"));
    }

    [Fact]
    public async Task OneSourceCannotBlockOtherPeopleFromSigningIn()
    {
        var admission = new AbuseAdmission(TimeProvider.System);
        var middleware = new AbuseProtection(_ => Task.CompletedTask);
        for (var i = 0; i < 200; i++)
            await middleware.InvokeAsync(Context("/api/v1/auth/login", "{\"email\":\"flood" + i + "@example.test\"}"), admission);
        var other = Context("/api/v1/auth/login", "{\"email\":\"person@example.test\"}", "192.0.2.10");
        await middleware.InvokeAsync(other, admission);
        Assert.Equal(200, other.Response.StatusCode);
    }

    [Fact]
    public async Task SpoofedForwardedHeaderDoesNotBypassIpBudget()
    {
        var admission = new AbuseAdmission(TimeProvider.System);
        var middleware = new AbuseProtection(_ => Task.CompletedTask);
        for (var i = 0; i < 21; i++)
        {
            var context = Context("/api/v1/auth/login", "{\"email\":\"user" + i + "@example.test\"}");
            context.Request.Headers["X-Forwarded-For"] = "192.0.2." + i;
            await middleware.InvokeAsync(context, admission); Assert.Equal(i < 20 ? 200 : 429, context.Response.StatusCode);
        }
    }

    [Fact]
    public void IdentityCacheIsBoundedAndRejectsFurtherKeysUntilExpiration()
    {
        var admission = new AbuseAdmission(TimeProvider.System);
        for (var i = 0; i < 4096; i++) Assert.True(admission.TryEnter("test", i.ToString(), 1, TimeSpan.FromMinutes(1), out _));
        Assert.False(admission.TryEnter("test", "overflow", 1, TimeSpan.FromMinutes(1), out _));
    }
}
