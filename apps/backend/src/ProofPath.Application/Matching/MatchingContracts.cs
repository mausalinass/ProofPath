using ProofPath.Domain.Matching;

namespace ProofPath.Application.Matching;

public sealed record MatchView(Guid Id, Guid JobId, Guid RequirementSetId, string ScoringVersion,
    DateTime CreatedAt, MatchResultDraft Result);
public sealed record MatchSummary(Guid Id, DateTime CreatedAt, string ScoringVersion,
    double? OverallScore, OverallMatchClassification? Classification, OverallMatchStatus Status,
    double EvaluationCoverage);

public sealed class MatchingProblem(string code, int status = 400) : Exception(code)
{
    public string Code { get; } = code;
    public int Status { get; } = status;
}

public interface IMatchingWorkspace
{
    /// <summary>Calculates and stores a new match for a user's job.</summary>
    Task<MatchView> CalculateAsync(string userId, Guid jobId, CancellationToken ct);
    /// <summary>Returns the newest match of a user's job, or null when there is none.</summary>
    Task<MatchView?> LatestAsync(string userId, Guid jobId, CancellationToken ct);
    /// <summary>Returns a specific match of a user's job, or null when not found.</summary>
    Task<MatchView?> GetAsync(string userId, Guid jobId, Guid matchId, CancellationToken ct);
    /// <summary>Lists match summaries of a user's job.</summary>
    Task<MatchSummary[]> ListAsync(string userId, Guid jobId, CancellationToken ct);
}
