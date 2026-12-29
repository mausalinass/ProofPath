using System.Net;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using ProofPath.Application.Analysis;
using ProofPath.Application.GitHub;
using ProofPath.Domain.Entities;
using ProofPath.Infrastructure.GitHub;
using ProofPath.Infrastructure.Identity;
using ProofPath.Infrastructure.Persistence;

namespace ProofPath.Api.Tests;

[Collection("PostgreSQL API")]
public sealed class LaunchBlockerTests(ApiFixture fixture)
{
    private const string Password = "Launch-tests.P4ssword!";

    private sealed class Sender : IAccountEmailSender
    {
        public bool Fail { get; set; }
        public List<(string Email, string Link)> Sent { get; } = [];
        public Task SendVerificationAsync(string email, string link, CancellationToken ct)
        {
            if (Fail) return Task.FromException(new IOException("private-provider-marker"));
            Sent.Add((email, link)); return Task.CompletedTask;
        }
        public Task SendPasswordResetAsync(string email, string link, CancellationToken ct) => Task.CompletedTask;
    }

    // Only account deletion is exercised: every other provider call must not happen.
    private class UnavailableGitHub : System.Reflection.DispatchProxy
    {
        protected override object? Invoke(System.Reflection.MethodInfo? method, object?[]? args) =>
            method!.Name == nameof(IGitHubProvider.RevokeInstallationAsync)
                ? Task.FromException(new GitHubProblem("GITHUB_DISCONNECT_FAILED", 502)) : throw new NotSupportedException(method.Name);
    }

    [Fact]
    public async Task AFailedVerificationEmailLeavesARecoverableAccount()
    {
        var sender = new Sender { Fail = true };
        await using var app = fixture.Factory.WithWebHostBuilder(builder =>
        {
            builder.ConfigureAppConfiguration((_, config) => config.AddInMemoryCollection(new Dictionary<string, string?>
                { ["Frontend:PublicUrl"] = "https://synthetic.example" }));
            builder.ConfigureTestServices(services =>
            {
                services.RemoveAll<IAccountEmailSender>(); services.AddSingleton<IAccountEmailSender>(sender);
                services.PostConfigure<Microsoft.AspNetCore.Identity.IdentityOptions>(options => options.SignIn.RequireConfirmedEmail = true);
            });
        });
        using var client = app.CreateClient(new WebApplicationFactoryClientOptions { AllowAutoRedirect = false });
        var email = $"{Guid.NewGuid():N}@example.test";
        using var registered = await Send(client, HttpMethod.Post, "/api/v1/auth/register", new { email, password = Password, firstName = "Ada" });
        Assert.Equal(HttpStatusCode.Created, registered.StatusCode);
        Assert.True((await registered.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("requiresEmailConfirmation").GetBoolean());
        Assert.Equal(HttpStatusCode.Forbidden, (await Send(client, HttpMethod.Post, "/api/v1/auth/login", new { email, password = Password })).StatusCode);

        sender.Fail = false;
        var replies = new List<string>();
        foreach (var (address, prefix) in new[] { (email, "/api/v1/auth"), ($"{Guid.NewGuid():N}@example.test", "/api/auth") })
        {
            using var response = await Send(client, HttpMethod.Post, prefix + "/resend-verification", new { email = address });
            Assert.Equal(HttpStatusCode.Accepted, response.StatusCode);
            replies.Add(await response.Content.ReadAsStringAsync());
        }
        Assert.Equal(replies[0], replies[1]);

        var sent = Assert.Single(sender.Sent); Assert.Equal(email, sent.Email);
        var link = new Uri(sent.Link); Assert.Equal("https://synthetic.example/verify-email", link.GetLeftPart(UriPartial.Path));
        var token = Microsoft.AspNetCore.WebUtilities.QueryHelpers.ParseQuery(link.Query)["token"].ToString();
        Assert.Equal(HttpStatusCode.NoContent, (await Send(client, HttpMethod.Post, "/api/v1/auth/confirm-email", new { email, token })).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await Send(client, HttpMethod.Post, "/api/v1/auth/login", new { email, password = Password })).StatusCode);
        // A verified account receives no further links.
        await Send(client, HttpMethod.Post, "/api/v1/auth/resend-verification", new { email });
        Assert.Single(sender.Sent);
    }

    [Fact]
    public async Task AFailedAnalysisIsReportedAndCanBeRetried()
    {
        var (client, _) = await SignedIn(fixture.Factory);
        using var owner = client;
        await using var scope = fixture.Factory.Services.CreateAsyncScope();
        await scope.ServiceProvider.GetRequiredService<ProofPathDbContext>().AnalysisJobs.ExecuteDeleteAsync();
        var queue = scope.ServiceProvider.GetRequiredService<IAnalysisQueue>();
        using var created = await Send(owner, HttpMethod.Post, "/api/v1/jobs", new { title = "Engineer", description = new string('x', 200) });
        var body = await created.Content.ReadFromJsonAsync<JsonElement>();
        var id = body.GetProperty("job").GetProperty("id").GetGuid(); var analysis = body.GetProperty("analysisJobId").GetGuid();
        Assert.Equal("Processing", body.GetProperty("job").GetProperty("status").GetString());

        await scope.ServiceProvider.GetRequiredService<ProofPathDbContext>().AnalysisJobs.Where(item => item.Id == analysis)
            .ExecuteUpdateAsync(set => set.SetProperty(item => item.Attempts, 2));
        Assert.True(await queue.FailAsync((await queue.ClaimAsync(default))!, "PROVIDER_CONFIGURATION_ERROR", true, default));
        Assert.Equal(("Failed", "Failed"), await Status(owner, id));

        Assert.Equal(HttpStatusCode.Accepted, (await Send(owner, HttpMethod.Post, $"/api/v1/analysis-jobs/{analysis}/retry", new { })).StatusCode);
        Assert.Equal(("Processing", "Processing"), await Status(owner, id));
        Assert.Equal(HttpStatusCode.NoContent, (await Send(owner, HttpMethod.Post, $"/api/v1/analysis-jobs/{analysis}/cancel", new { })).StatusCode);
        Assert.Equal(("Failed", "Failed"), await Status(owner, id));
    }

    [Fact]
    public async Task AccountDeletionDoesNotDependOnGitHub()
    {
        await using var app = fixture.Factory.WithWebHostBuilder(builder => builder.ConfigureTestServices(services =>
        {
            services.RemoveAll<IGitHubProvider>();
            services.AddSingleton(System.Reflection.DispatchProxy.Create<IGitHubProvider, UnavailableGitHub>());
        }));
        var (client, email) = await SignedIn(app);
        using var owner = client;
        await using (var scope = app.Services.CreateAsyncScope())
        {
            var database = scope.ServiceProvider.GetRequiredService<ProofPathDbContext>();
            var profile = await database.CandidateProfiles.SingleAsync(item => database.Users.Any(user => user.Id == item.UserId && user.Email == email));
            var account = new ConnectedAccount { Id = Guid.NewGuid(), CandidateProfileId = profile.Id, Provider = "GitHub", ExternalAccountId = RandomNumberGenerator.GetInt32(1, int.MaxValue),
                ExternalLogin = "synthetic", Status = ConnectedAccountStatus.Active, OwnershipVerifiedAt = DateTime.UtcNow, ConnectedAt = DateTime.UtcNow, UpdatedAt = DateTime.UtcNow };
            database.ConnectedAccounts.Add(account);
            database.GitHubInstallations.Add(new GitHubInstallation { Id = Guid.NewGuid(), ConnectedAccountId = account.Id, InstallationId = RandomNumberGenerator.GetInt32(1, int.MaxValue),
                TargetLogin = "synthetic", CreatedAt = DateTime.UtcNow, UpdatedAt = DateTime.UtcNow });
            await database.SaveChangesAsync();
        }
        Assert.Equal(HttpStatusCode.NoContent, (await Send(owner, HttpMethod.Delete, "/api/v1/account", new { confirm = true, password = Password })).StatusCode);
        await using var verification = app.Services.CreateAsyncScope();
        Assert.False(await verification.ServiceProvider.GetRequiredService<ProofPathDbContext>().Users.AnyAsync(user => user.Email == email));
    }

    [Theory]
    [InlineData("[]")]
    [InlineData("\"text\"")]
    [InlineData("42")]
    public void APackageManifestThatIsNotAnObjectIsIgnored(string content)
    {
        var method = typeof(DeterministicRepositoryAnalyzer).GetMethod("TryDependencies", System.Reflection.BindingFlags.NonPublic | System.Reflection.BindingFlags.Static)!;
        Assert.False((bool)method.Invoke(null, [content, null])!);
    }

    private static async Task<(string?, string?)> Status(HttpClient client, Guid id)
    {
        var detail = await client.GetFromJsonAsync<JsonElement>($"/api/v1/jobs/{id}");
        var list = await client.GetFromJsonAsync<JsonElement>("/api/v1/jobs");
        return (detail.GetProperty("status").GetString(), list.EnumerateArray().Single(item => item.GetProperty("id").GetGuid() == id).GetProperty("status").GetString());
    }
    private static async Task<HttpResponseMessage> Send(HttpClient client, HttpMethod method, string path, object body)
    {
        var token = await client.GetFromJsonAsync<JsonElement>("/api/v1/auth/csrf");
        using var request = new HttpRequestMessage(method, path) { Content = JsonContent.Create(body) };
        request.Headers.Add("X-CSRF-TOKEN", token.GetProperty("token").GetString());
        return await client.SendAsync(request);
    }
    private static async Task<(HttpClient Client, string Email)> SignedIn(WebApplicationFactory<Program> app)
    {
        var client = app.CreateClient(new WebApplicationFactoryClientOptions { AllowAutoRedirect = false }); var email = $"{Guid.NewGuid():N}@example.test";
        (await Send(client, HttpMethod.Post, "/api/v1/auth/register", new { email, password = Password, firstName = "Ada" })).EnsureSuccessStatusCode();
        (await Send(client, HttpMethod.Post, "/api/v1/auth/login", new { email, password = Password })).EnsureSuccessStatusCode();
        return (client, email);
    }
}
