using System.Security.Claims;
using System.Text.Json.Serialization;
using ProofPath.Application.Analysis;
using ProofPath.Application.GitHub;

namespace ProofPath.Api.Endpoints;

public static class GitHubEndpoints
{
    public static IEndpointRouteBuilder MapGitHubEndpoints(this IEndpointRouteBuilder endpoints)
    {
        var group = endpoints.MapGroup("/api/v1/github").RequireAuthorization();
        group.AddEndpointFilter(async (context, next) =>
        {
            try { return await next(context); }
            catch (GitHubProblem problem) { return Results.Problem(Message(problem.Code), statusCode: problem.Status, extensions: new Dictionary<string, object?> { ["code"] = problem.Code }); }
            catch (AnalysisFailure failure)
            {
                if (failure.RetryNotBefore is { } retryAt)
                    context.HttpContext.Response.Headers.RetryAfter = retryAt.ToString("R");
                var status = failure.Code switch
                {
                    "GITHUB_RATE_LIMITED" => 429,
                    "GITHUB_ACCESS_LOST" or "GITHUB_PERMISSIONS_INVALID" or "GITHUB_REPOSITORY_NOT_GRANTED" => 403,
                    "GITHUB_APP_CREDENTIALS" => 503,
                    _ => 502
                };
                return Results.Problem(Message(failure.Code), statusCode: status,
                    extensions: new Dictionary<string, object?> { ["code"] = failure.Code });
            }
        });
        group.MapGet("/status", (ClaimsPrincipal user, IGitHubWorkspace workspace, CancellationToken ct) => workspace.StatusAsync(UserId(user), ct));
        group.MapPost("/connect", async (ClaimsPrincipal user, IGitHubWorkspace workspace, CancellationToken ct) =>
            Results.Ok(new { url = (await workspace.BeginConnectionAsync(UserId(user), ct)).ToString() }));
        group.MapGet("/callback", async (string? state, string? code, long? installation_id, string? setup_action, string? error,
            ClaimsPrincipal user, IGitHubWorkspace workspace, IConfiguration configuration, HttpRequest request, CancellationToken ct) =>
        {
            try
            {
                if (error is not null) throw new GitHubProblem("GITHUB_INSTALLATION_NOT_AUTHORIZED", 403);
                if (string.IsNullOrWhiteSpace(state)) throw new GitHubProblem("GITHUB_STATE_INVALID");
                if (code is null && installation_id is long installationId && setup_action is not null)
                    return Results.Redirect((await workspace.AuthorizeInstallationAsync(UserId(user), state, installationId, setup_action, ct)).ToString());
                if (code is null || setup_action is not null) throw new GitHubProblem("GITHUB_STATE_INVALID");
                var next = await workspace.CompleteConnectionAsync(UserId(user), state, code, installation_id, ct);
                if (next is not null) return Results.Redirect(next.ToString());
                return Results.Redirect(configuration["Frontend:GitHubReturnUrl"] ?? "http://localhost:5173/onboarding/github?github=connected");
            }
            catch (GitHubProblem problem) when (WantsHtml(request))
            {
                return CallbackError(problem.Code);
            }
            catch (AnalysisFailure) when (WantsHtml(request))
            {
                return CallbackError("GITHUB_AUTHORIZATION_UNAVAILABLE");
            }
        });
        group.MapPost("/disconnect", async (ClaimsPrincipal user, IGitHubWorkspace workspace, CancellationToken ct) =>
        { await workspace.DisconnectAsync(UserId(user), ct); return Results.NoContent(); });
        group.MapGet("/repositories", (bool? sync, ClaimsPrincipal user, IGitHubWorkspace workspace, CancellationToken ct) =>
            workspace.RepositoriesAsync(UserId(user), sync == true, ct));
        group.MapPut("/repositories/selection", async (SelectionRequest request, ClaimsPrincipal user, IGitHubWorkspace workspace, CancellationToken ct) =>
        {
            if (request.RepositoryIds is null) return Results.BadRequest();
            await workspace.SaveSelectionAsync(UserId(user), request.RepositoryIds, ct);
            return Results.NoContent();
        });
        group.MapPut("/repositories/selection/{repositoryId:long}", async (long repositoryId, ClaimsPrincipal user, IGitHubWorkspace workspace, CancellationToken ct) =>
        { await workspace.SetRepositorySelectionAsync(UserId(user), repositoryId, include: true, ct); return Results.NoContent(); });
        group.MapDelete("/repositories/selection/{repositoryId:long}", async (long repositoryId, ClaimsPrincipal user, IGitHubWorkspace workspace, CancellationToken ct) =>
        { await workspace.SetRepositorySelectionAsync(UserId(user), repositoryId, include: false, ct); return Results.NoContent(); });
        group.MapPost("/scans", async (ClaimsPrincipal user, IGitHubWorkspace workspace, CancellationToken ct) =>
        { var ids = await workspace.ScanAsync(UserId(user), ct); return Results.Accepted(value: new { analysisJobIds = ids }); });
        group.MapGet("/evidence", (ClaimsPrincipal user, IGitHubWorkspace workspace, CancellationToken ct) => workspace.EvidenceAsync(UserId(user), ct));
        return endpoints;
    }
    private static bool WantsHtml(HttpRequest request) => request.Headers.Accept.Any(value =>
        value?.Contains("text/html", StringComparison.OrdinalIgnoreCase) == true);

    private static IResult CallbackError(string code)
    {
        // Fixed same-origin destination; never echo provider descriptions, state, or authorization codes.
        var safe = code is "GITHUB_INSTALLATION_ALREADY_LINKED" or "GITHUB_INSTALLATION_NOT_AUTHORIZED" or
            "GITHUB_STATE_INVALID" or "GITHUB_STATE_REPLAYED" or "GITHUB_PERMISSIONS_INVALID"
            ? code : "GITHUB_AUTHORIZATION_UNAVAILABLE";
        return Results.Redirect("/onboarding/github?github_error=" + safe);
    }

    private static string UserId(ClaimsPrincipal user) => user.FindFirstValue(ClaimTypes.NameIdentifier)!;
    private static string Message(string code) => code switch
    {
        "GITHUB_NOT_CONFIGURED" => "GitHub App credentials are not configured for this environment.",
        "GITHUB_APP_CREDENTIALS" => "The GitHub App is not configured correctly. Contact support.",
        "GITHUB_RATE_LIMITED" => "GitHub is limiting requests. Wait before trying again.",
        "GITHUB_ACCESS_LOST" or "GITHUB_REPOSITORY_NOT_GRANTED" => "Review the repositories granted to the GitHub App, then refresh or reconnect.",
        "GITHUB_STATE_INVALID" or "GITHUB_STATE_REPLAYED" => "This GitHub connection request expired or was already used. Start again.",
        "GITHUB_INSTALLATION_NOT_AUTHORIZED" => "Authorize your personal GitHub App installation to continue.",
        "GITHUB_INSTALLATION_ALREADY_LINKED" => "This GitHub account is already linked or must be disconnected before switching accounts.",
        "GITHUB_AUTHORIZATION_UNAVAILABLE" => "GitHub could not verify your authorization. Start again in a moment.",
        "GITHUB_PERMISSIONS_INVALID" => "The GitHub App must have read-only Contents and Metadata permissions.",
        "REPOSITORY_LIMIT_EXCEEDED" => "Select no more than five repositories.",
        "REPOSITORY_NOT_AUTHORIZED" => "One or more repositories are outside the GitHub installation.",
        "REPOSITORY_NOT_FOUND" => "The repository is not available in your GitHub installation.",
        "REPOSITORY_SELECTION_REQUIRED" => "Select at least one repository before analysis.",
        _ => "GitHub could not complete this request. Retry or reconnect the source."
    };
    [JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
    public sealed record SelectionRequest(long[] RepositoryIds);
}
