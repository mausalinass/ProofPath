using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using ProofPath.Application.Resumes;
using ProofPath.Domain.Entities;
using ProofPath.Infrastructure.Persistence;

namespace ProofPath.Infrastructure.Resumes;

public sealed class ResumePersistence(ProofPathDbContext database) : IResumePersistence
{
    /// <summary>Query of the resumes the user owns.</summary>
    private IQueryable<Resume> Owned(string userId) => database.Resumes.Where(resume =>
        database.CandidateProfiles.Any(profile => profile.Id == resume.CandidateProfileId && profile.UserId == userId));
    private sealed class Transaction(IDbContextTransaction transaction, Guid profileId) : IResumeTransaction
    {
        public Guid CandidateProfileId => profileId;
        /// <inheritdoc />
        public Task CommitAsync(CancellationToken ct) => transaction.CommitAsync(ct);
        /// <inheritdoc />
        public ValueTask DisposeAsync() => transaction.DisposeAsync();
    }
    /// <summary>Starts a transaction and locks the user's profile row; throws when there is no profile.</summary>
    public async Task<IResumeTransaction> BeginAsync(string userId, CancellationToken ct)
    {
        var transaction = await database.Database.BeginTransactionAsync(ct);
        try
        {
            var profiles = await database.CandidateProfiles.FromSqlInterpolated($"""SELECT * FROM "CandidateProfiles" WHERE "UserId" = {userId} FOR UPDATE""")
                .AsNoTracking().ToListAsync(ct);
            var profile = profiles.SingleOrDefault() ?? throw new ResumeProblem("PROFILE_REQUIRED", 409);
            return new Transaction(transaction, profile.Id);
        }
        catch { await transaction.DisposeAsync(); throw; }
    }
    /// <summary>Assigns the owner and next version and commits the new resume record.</summary>
    public async Task ReserveAsync(string userId, Resume resume, CancellationToken ct)
    {
        await using var transaction = await BeginAsync(userId, ct); resume.CandidateProfileId = transaction.CandidateProfileId;
        resume.Version = (await database.Resumes.Where(item => item.CandidateProfileId == resume.CandidateProfileId).MaxAsync(item => (int?)item.Version, ct) ?? 0) + 1;
        database.Resumes.Add(resume); await database.SaveChangesAsync(ct); await transaction.CommitAsync(ct);
    }
    /// <inheritdoc />
    public Task<Resume?> FindAsync(string userId, Guid id, CancellationToken ct) => Owned(userId).SingleOrDefaultAsync(item => item.Id == id, ct);
    /// <summary>Lists the user's resumes, newest version first.</summary>
    public Task<ResumeSummary[]> ListAsync(string userId, CancellationToken ct) => Owned(userId).AsNoTracking()
        .OrderByDescending(item => item.Version).Select(item => new ResumeSummary(item.Id, item.Version, item.FileName,
            item.Length, item.Status, item.AnalysisJobId, item.CreatedAt,
            database.ResumeExtractions.Where(extraction => extraction.ResumeId == item.Id).Select(extraction => extraction.ConfirmedAt).FirstOrDefault(),
            database.ResumeExtractions.Any(extraction => extraction.ResumeId == item.Id && extraction.Active))).ToArrayAsync(ct);
    /// <summary>Returns the extraction of a resume the user owns, or null.</summary>
    public Task<ResumeExtraction?> ExtractionAsync(string userId, Guid id, CancellationToken ct) =>
        database.ResumeExtractions.SingleOrDefaultAsync(item => item.ResumeId == id && Owned(userId).Any(resume => resume.Id == id), ct);
    /// <summary>Returns input details only for the candidate's resume that is still processing.</summary>
    public Task<ResumeInput?> GetInputAsync(Guid candidateProfileId, Guid resumeId, CancellationToken ct) => database.Resumes.AsNoTracking()
        .Where(item => item.CandidateProfileId == candidateProfileId && item.Id == resumeId && item.Status == "Processing")
        .Select(item => new ResumeInput(item.Id, item.StorageKey, item.ContentType)).SingleOrDefaultAsync(ct);
    /// <inheritdoc />
    public Task SaveAsync(CancellationToken ct) => database.SaveChangesAsync(ct);
    /// <summary>Discards tracked changes and marks the upload as failed.</summary>
    public async Task MarkUploadFailedAsync(Guid id, CancellationToken ct)
    {
        database.ChangeTracker.Clear();
        await database.Resumes.Where(item => item.Id == id).ExecuteUpdateAsync(set => set.SetProperty(item => item.Status, "UploadFailed"), ct);
    }
    /// <inheritdoc />
    public Task DeactivateAsync(string userId, CancellationToken ct) => database.ResumeExtractions
        .Where(item => Owned(userId).Any(resume => resume.Id == item.ResumeId) && item.Active)
        .ExecuteUpdateAsync(set => set.SetProperty(item => item.Active, false), ct);
    /// <inheritdoc />
    public Task<Dictionary<string, string>> AliasesAsync(CancellationToken ct) => database.SkillAliases.AsNoTracking()
        .ToDictionaryAsync(item => item.Alias, item => item.SkillId, ct);
    /// <inheritdoc />
    public void AddFact(CandidateFact fact) => database.Add(fact);
    /// <inheritdoc />
    public void AddEvidence(EvidenceItem evidence) => database.EvidenceItems.Add(evidence);
    /// <inheritdoc />
    public void AddBehavior(BehavioralEvidenceItem evidence) => database.BehavioralEvidenceItems.Add(evidence);
}
