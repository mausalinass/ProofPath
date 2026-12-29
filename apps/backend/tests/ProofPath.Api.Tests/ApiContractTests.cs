using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Routing;
using Microsoft.Extensions.DependencyInjection;

namespace ProofPath.Api.Tests;

// Freezes the public surface so that internal restructuring cannot change it unnoticed.
[Collection("PostgreSQL API")]
public sealed class ApiContractTests(ApiFixture fixture)
{
    private static readonly string[] Auth = ["confirm-email", "forgot-password", "resend-verification", "login", "register", "reset-password"];

    [Fact]
    public void RoutesAndAuthorizationAreUnchanged()
    {
        var expected = new[] { "/api/auth", "/api/v1/auth" }.SelectMany(prefix => Auth.Select(action => $"POST {prefix}/{action}")
            .Append($"POST {prefix}/logout [user]").Append($"GET {prefix}/me [user]")).Concat([
            "GET /api/v1/auth/csrf",
            "GET /api/v1/profile [user]", "PUT /api/v1/profile [user]", "GET /api/v1/home [user]", "DELETE /api/v1/account [user]",
            "GET /api/v1/profile/history/evaluations [user]", "GET /api/v1/profile/history/matches [user]",
            "GET /api/v1/analysis-jobs/{id:guid} [user]", "POST /api/v1/analysis-jobs/{id:guid}/cancel [user]",
            "POST /api/v1/analysis-jobs/{id:guid}/retry [user]",
            "GET /api/v1/resumes/ [user]", "POST /api/v1/resumes/ [user]", "GET /api/v1/resumes/{id:guid} [user]",
            "GET /api/v1/resumes/{id:guid}/download [user]", "GET /api/v1/resumes/{id:guid}/extraction [user]",
            "PUT /api/v1/resumes/{id:guid}/extraction [user]", "POST /api/v1/resumes/{id:guid}/confirm [user]",
            "GET /api/v1/github/status [user]", "POST /api/v1/github/connect [user]", "GET /api/v1/github/callback [user]",
            "POST /api/v1/github/disconnect [user]", "GET /api/v1/github/repositories [user]",
            "PUT /api/v1/github/repositories/selection [user]", "PUT /api/v1/github/repositories/selection/{repositoryId:long} [user]",
            "DELETE /api/v1/github/repositories/selection/{repositoryId:long} [user]", "POST /api/v1/github/scans [user]",
            "GET /api/v1/github/evidence [user]",
            "GET /api/v1/jobs/ [user]", "GET /api/v1/jobs/skills [user]", "POST /api/v1/jobs/ [user]", "GET /api/v1/jobs/{id:guid} [user]",
            "PUT /api/v1/jobs/{id:guid} [user]", "GET /api/v1/jobs/{id:guid}/requirements [user]",
            "PUT /api/v1/jobs/{id:guid}/requirements [user]", "POST /api/v1/jobs/{id:guid}/confirm [user]",
            "POST /api/v1/jobs/{jobId:guid}/matches/ [user]", "GET /api/v1/jobs/{jobId:guid}/matches/ [user]",
            "GET /api/v1/jobs/{jobId:guid}/matches/latest [user]", "GET /api/v1/jobs/{jobId:guid}/matches/{matchId:guid} [user]",
            "GET /api/v1/jobs/{jobId:guid}/tracking [user]", "PUT /api/v1/jobs/{jobId:guid}/tracking [user]",
            "GET /api/v1/jobs/{jobId:guid}/recommendations [user]",
            "PUT /api/v1/jobs/{jobId:guid}/recommendations/{recommendationId:guid} [user]",
            "GET /api/v1/jobs/{jobId:guid}/score-history [user]", "POST /api/v1/jobs/{jobId:guid}/rescan [user]"
        ]);
        using var client = fixture.Client();
        var actual = fixture.Factory.Services.GetRequiredService<EndpointDataSource>().Endpoints.OfType<RouteEndpoint>()
            .Where(endpoint => endpoint.RoutePattern.RawText!.StartsWith("/api", StringComparison.Ordinal))
            .Select(endpoint => $"{endpoint.Metadata.GetMetadata<HttpMethodMetadata>()!.HttpMethods.Single()} {endpoint.RoutePattern.RawText}" +
                (endpoint.Metadata.GetMetadata<IAuthorizeData>() is null ? "" : " [user]"));
        Assert.Equal(expected.Order(StringComparer.Ordinal), actual.Order(StringComparer.Ordinal));
    }

    [Theory]
    [InlineData("POST", "/api/v1/jobs/", 400, "JOB_DESCRIPTION_LENGTH", "Enter a job description between 100 and 50,000 characters.")]
    [InlineData("POST", "/api/v1/jobs/7b0c7f3e-0000-4000-8000-000000000001/matches/", 404, "JOB_NOT_FOUND", "The job was not found.")]
    [InlineData("POST", "/api/v1/jobs/7b0c7f3e-0000-4000-8000-000000000001/rescan", 404, "JOB_NOT_FOUND", "The job was not found.")]
    [InlineData("GET", "/api/v1/jobs/7b0c7f3e-0000-4000-8000-000000000001/tracking", 404, "JOB_NOT_FOUND", "The job was not found.")]
    [InlineData("POST", "/api/v1/resumes/", 400, "MULTIPART_REQUIRED", "Send exactly one PDF or DOCX file.")]
    [InlineData("POST", "/api/v1/github/scans", 409, "GITHUB_NOT_CONNECTED", "GitHub could not complete this request. Retry or reconnect the source.")]
    public async Task ProblemResponsesKeepTheirCodeStatusAndMessage(string method, string path, int status, string code, string detail)
    {
        using var client = await SignedIn();
        using var response = await Send(client, new HttpMethod(method), path, new { description = "short" });
        var body = await response.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal((status, code, detail), ((int)response.StatusCode, body.GetProperty("code").GetString()!, body.GetProperty("detail").GetString()!));
        Assert.True(response.Headers.CacheControl!.NoStore);
    }

    [Fact]
    public async Task WritesWithoutTheAntiforgeryTokenAreRejected()
    {
        using var client = fixture.Client();
        using var response = await client.PostAsJsonAsync("/api/v1/auth/login", new { email = "a@example.test", password = "x" });
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal("CSRF_INVALID", (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("code").GetString());
    }

    private static async Task<HttpResponseMessage> Send(HttpClient client, HttpMethod method, string path, object body)
    {
        var token = await client.GetFromJsonAsync<JsonElement>("/api/v1/auth/csrf");
        using var request = new HttpRequestMessage(method, path);
        if (method != HttpMethod.Get) request.Content = JsonContent.Create(body);
        request.Headers.Add("X-CSRF-TOKEN", token.GetProperty("token").GetString());
        return await client.SendAsync(request);
    }
    private async Task<HttpClient> SignedIn()
    {
        var client = fixture.Client(); var email = $"{Guid.NewGuid():N}@example.test"; const string password = "Test-only.P4ssword!";
        (await Send(client, HttpMethod.Post, "/api/v1/auth/register", new { email, password, firstName = "Ada" })).EnsureSuccessStatusCode();
        (await Send(client, HttpMethod.Post, "/api/v1/auth/login", new { email, password })).EnsureSuccessStatusCode();
        return client;
    }
}
