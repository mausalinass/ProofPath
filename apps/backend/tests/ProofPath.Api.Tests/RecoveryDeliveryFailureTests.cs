using System.Collections.Concurrent;
using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Logging;
using ProofPath.Infrastructure.Identity;

namespace ProofPath.Api.Tests;

[Collection("PostgreSQL API")]
public sealed class RecoveryDeliveryFailureTests(ApiFixture fixture)
{
    [Theory]
    [InlineData("/api/v1/auth", "io")]
    [InlineData("/api/v1/auth", "http")]
    [InlineData("/api/v1/auth", "timeout")]
    [InlineData("/api/v1/auth", "configuration")]
    [InlineData("/api/auth", "io")]
    [InlineData("/api/v1/auth", "success")]
    public async Task DeliveryOutcomeCannotIdentifyKnownUnknownOrUnverifiedAccounts(string prefix, string outcome)
    {
        var sender = new Sender(outcome);
        var logs = new CaptureLogs();
        using var app = fixture.Factory.WithWebHostBuilder(builder =>
        {
            builder.ConfigureAppConfiguration((_, config) => config.AddInMemoryCollection(
                new Dictionary<string, string?> { ["Frontend:PublicUrl"] = "https://synthetic.example" }));
            builder.ConfigureServices(services =>
            {
                services.RemoveAll<IAccountEmailSender>();
                services.AddSingleton<IAccountEmailSender>(sender);
            });
            builder.ConfigureLogging(logging => logging.AddProvider(logs));
        });
        using var client = app.CreateClient(new WebApplicationFactoryClientOptions { AllowAutoRedirect = false });
        var known = $"{Guid.NewGuid():N}@example.test";
        var unverified = $"{Guid.NewGuid():N}@example.test";
        const string password = "Synthetic-original.P4ssword!";
        using (var scope = app.Services.CreateScope())
        {
            var users = scope.ServiceProvider.GetRequiredService<UserManager<ApplicationUser>>();
            foreach (var (email, confirmed) in new[] { (known, true), (unverified, false) })
                Assert.True((await users.CreateAsync(new ApplicationUser
                    { Email = email, UserName = email, EmailConfirmed = confirmed }, password)).Succeeded);
        }
        var replies = new List<string>();
        foreach (var email in new[] { known, $"{Guid.NewGuid():N}@example.test", unverified })
        {
            var csrf = await client.GetFromJsonAsync<JsonElement>("/api/v1/auth/csrf");
            using var request = new HttpRequestMessage(HttpMethod.Post, prefix + "/forgot-password")
                { Content = JsonContent.Create(new { email }) };
            request.Headers.Add("X-CSRF-TOKEN", csrf.GetProperty("token").GetString());
            using var response = await client.SendAsync(request);
            Assert.Equal(HttpStatusCode.Accepted, response.StatusCode);
            Assert.Equal("application/json", response.Content.Headers.ContentType?.MediaType);
            replies.Add(await response.Content.ReadAsStringAsync());
        }
        Assert.All(replies, reply => Assert.Equal(replies[0], reply));
        Assert.Equal(1, sender.Calls);
        using (var scope = app.Services.CreateScope())
        {
            var users = scope.ServiceProvider.GetRequiredService<UserManager<ApplicationUser>>();
            Assert.True(await users.CheckPasswordAsync((await users.FindByEmailAsync(known))!, password));
        }
        var warnings = logs.Events.Where(e => e.EventId == 4101).ToArray();
        Assert.Equal(outcome == "success" ? 0 : 1, warnings.Length);
        Assert.All(warnings, item =>
        {
            Assert.Equal("Account recovery email delivery failed.", item.Text);
            Assert.Null(item.Exception);
        });
        Assert.DoesNotContain(logs.Events, item => item.Text.Contains("private-provider-marker") ||
            item.Text.Contains("token=") || item.Text.Contains(known));
    }

    private sealed class Sender(string outcome) : IAccountEmailSender
    {
        public int Calls { get; private set; }
        public Task SendVerificationAsync(string email, string link, CancellationToken ct) => Task.CompletedTask;
        public Task SendPasswordResetAsync(string email, string link, CancellationToken ct)
        {
            Calls++;
            Exception? error = outcome switch
            {
                "io" => new IOException("private-provider-marker"),
                "http" => new HttpRequestException("private-provider-marker"),
                "timeout" => new TaskCanceledException("private-provider-marker"),
                "configuration" => new InvalidOperationException("private-provider-marker"),
                _ => null
            };
            return error is null ? Task.CompletedTask : Task.FromException(error);
        }
    }

    private sealed class CaptureLogs : ILoggerProvider
    {
        public ConcurrentQueue<(int EventId, string Text, Exception? Exception)> Events { get; } = new();
        public ILogger CreateLogger(string categoryName) => new Logger(Events);
        public void Dispose() { }
        private sealed class Logger(ConcurrentQueue<(int EventId, string Text, Exception? Exception)> events) : ILogger
        {
            public IDisposable? BeginScope<TState>(TState state) where TState : notnull => null;
            public bool IsEnabled(LogLevel level) => true;
            public void Log<TState>(LogLevel level, EventId id, TState state, Exception? exception,
                Func<TState, Exception?, string> formatter) => events.Enqueue((id.Id, formatter(state, exception), exception));
        }
    }
}
