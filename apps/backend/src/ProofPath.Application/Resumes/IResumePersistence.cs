using ProofPath.Domain.Entities;

namespace ProofPath.Application.Resumes;

public interface IResumeTransaction : IAsyncDisposable
{
    Guid CandidateProfileId { get; }
    /// <summary>Commits the transaction.</summary>
    Task CommitAsync(CancellationToken ct);
}
public interface IResumePersistence : IResumeInputReader
{
    /// <summary>Starts a transaction holding the lock on the user's profile.</summary>
    Task<IResumeTransaction> BeginAsync(string userId, CancellationToken ct);
    /// <summary>Saves a new resume record for the user before its file is stored.</summary>
    Task ReserveAsync(string userId, Resume resume, CancellationToken ct);
    /// <summary>Returns the user's resume, or null when not found.</summary>
    Task<Resume?> FindAsync(string userId, Guid id, CancellationToken ct);
    /// <summary>Lists the user's resumes.</summary>
    Task<ResumeSummary[]> ListAsync(string userId, CancellationToken ct);
    /// <summary>Returns the extraction of the user's resume, or null when not found.</summary>
    Task<ResumeExtraction?> ExtractionAsync(string userId, Guid id, CancellationToken ct);
    /// <summary>Saves pending changes.</summary>
    Task SaveAsync(CancellationToken ct);
    /// <summary>Marks a resume upload as failed.</summary>
    Task MarkUploadFailedAsync(Guid id, CancellationToken ct);
    /// <summary>Deactivates the user's active resume extractions.</summary>
    Task DeactivateAsync(string userId, CancellationToken ct);
    /// <summary>Returns the map from skill alias to skill id.</summary>
    Task<Dictionary<string, string>> AliasesAsync(CancellationToken ct);
    /// <summary>Adds a candidate fact to be saved.</summary>
    void AddFact(CandidateFact fact);
    /// <summary>Adds a skill evidence item to be saved.</summary>
    void AddEvidence(EvidenceItem evidence);
    /// <summary>Adds a behavioral evidence item to be saved.</summary>
    void AddBehavior(BehavioralEvidenceItem evidence);
}
