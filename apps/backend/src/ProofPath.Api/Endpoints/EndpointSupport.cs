using System.Security.Claims;

namespace ProofPath.Api.Endpoints;

internal static class EndpointSupport
{
    /// <summary>Returns the id of the signed-in user; only valid on endpoints that require authorization.</summary>
    public static string UserId(this ClaimsPrincipal user) => user.FindFirstValue(ClaimTypes.NameIdentifier)!;

    /// <summary>Builds the problem response shared by all endpoints, with its stable machine-readable code.</summary>
    public static IResult CodedProblem(string code, string message, int status) =>
        Results.Problem(message, statusCode: status, extensions: new Dictionary<string, object?> { ["code"] = code });
}
