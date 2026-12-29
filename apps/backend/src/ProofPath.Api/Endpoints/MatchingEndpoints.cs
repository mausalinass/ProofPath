using System.Security.Claims;
using ProofPath.Application.Matching;

namespace ProofPath.Api.Endpoints;

public static class MatchingEndpoints
{
    /// <summary>Maps the routes that calculate and read job matches.</summary>
    public static IEndpointRouteBuilder MapMatchingEndpoints(this IEndpointRouteBuilder endpoints)
    {
        var group = endpoints.MapGroup("/api/v1/jobs/{jobId:guid}/matches").RequireAuthorization();
        group.AddEndpointFilter(async (context, next) =>
        {
            try { return await next(context); }
            catch (MatchingProblem problem)
            {
                var message = problem.Code switch
                {
                    "REQUIREMENTS_NOT_CONFIRMED" => "Confirm the current requirement set before calculating a match.",
                    "JOB_NOT_FOUND" => "The job was not found.",
                    _ => "The match could not be calculated."
                };
                return EndpointSupport.CodedProblem(problem.Code, message, problem.Status);
            }
        });
        group.MapPost("/", async (Guid jobId, ClaimsPrincipal user, IMatchingWorkspace workspace, CancellationToken ct) =>
        {
            var result = await workspace.CalculateAsync(user.UserId(), jobId, ct);
            return Results.Created($"/api/v1/jobs/{jobId}/matches/{result.Id}", result);
        });
        group.MapGet("/", (Guid jobId, ClaimsPrincipal user, IMatchingWorkspace workspace, CancellationToken ct) =>
            workspace.ListAsync(user.UserId(), jobId, ct));
        group.MapGet("/latest", async (Guid jobId, ClaimsPrincipal user, IMatchingWorkspace workspace, CancellationToken ct) =>
            await workspace.LatestAsync(user.UserId(), jobId, ct) is { } result ? Results.Ok(result) : Results.NotFound());
        group.MapGet("/{matchId:guid}", async (Guid jobId, Guid matchId, ClaimsPrincipal user, IMatchingWorkspace workspace, CancellationToken ct) =>
            await workspace.GetAsync(user.UserId(), jobId, matchId, ct) is { } result ? Results.Ok(result) : Results.NotFound());
        return endpoints;
    }
}
