using ProofPath.Domain.Entities;

namespace ProofPath.Application.Analysis;

public sealed record AnalysisLease(Guid Id, Guid CandidateProfileId, AnalysisKind Kind, Guid ResourceId,
    string InputVersion, Guid Token, DateTime ExpiresAt, int Attempt);
public sealed record AnalysisOutput(string ResultJson, bool Partial = false);
public sealed record AnalysisStatus(Guid Id, AnalysisKind Kind, Guid ResourceId, AnalysisState State,
    int Attempts, string? ErrorCode, bool Retryable, DateTime CreatedAt, DateTime UpdatedAt);

public interface IAnalysisQueue
{
    /// <summary>Queues an analysis of a user's resource for a given input version and returns its job id.</summary>
    Task<Guid> EnqueueAsync(string userId, AnalysisKind kind, Guid resourceId, string inputVersion, CancellationToken ct);
    /// <summary>Leases the next job available for processing, or returns null when there is none.</summary>
    Task<AnalysisLease?> ClaimAsync(CancellationToken ct);
    /// <summary>Tells whether the lease is still the current one for its job.</summary>
    Task<bool> IsCurrentAsync(AnalysisLease lease, CancellationToken ct);
    /// <summary>Stores the output of a leased job; returns false when it was not accepted.</summary>
    Task<bool> CompleteAsync(AnalysisLease lease, AnalysisOutput output, CancellationToken ct);
    /// <summary>Records a failed attempt of a leased job, optionally with the earliest retry time.</summary>
    Task<bool> FailAsync(AnalysisLease lease, string errorCode, bool retryable, CancellationToken ct, DateTimeOffset? retryNotBefore = null);
    /// <summary>Returns the status of a user's job, or null when not found.</summary>
    Task<AnalysisStatus?> GetAsync(string userId, Guid id, CancellationToken ct);
    /// <summary>Cancels a user's job; returns false when it could not be cancelled.</summary>
    Task<bool> CancelAsync(string userId, Guid id, CancellationToken ct);
    /// <summary>Requeues a user's job; returns false when it could not be retried.</summary>
    Task<bool> RetryAsync(string userId, Guid id, CancellationToken ct);
}

// Handlers only read input and return a draft. Queue completion is fenced by its lease;
// authoritative candidate facts are materialized separately upon user confirmation.
public interface IAnalysisCompletion
{
    /// <summary>Persists the output of a completed analysis for the leased job.</summary>
    Task SaveAsync(AnalysisLease lease, AnalysisOutput output, CancellationToken ct);
}

public interface IAnalysisHandler
{
    AnalysisKind Kind { get; }
    /// <summary>Processes the leased job's input and returns a draft result.</summary>
    Task<AnalysisOutput> ProcessAsync(AnalysisLease lease, CancellationToken ct);
}

public sealed class AnalysisFailure(string code, bool retryable, DateTimeOffset? retryNotBefore = null) : Exception(code)
{
    public string Code { get; } = code;
    public bool Retryable { get; } = retryable;
    public DateTimeOffset? RetryNotBefore { get; } = retryNotBefore;
}
