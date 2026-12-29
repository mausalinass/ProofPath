using System.Net;
using System.Net.Http.Json;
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
