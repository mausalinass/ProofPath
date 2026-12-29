namespace ProofPath.Application.GitHub;

public sealed class GitHubProblem(string code, int status = 400) : Exception(code)
{
    public string Code { get; } = code;
    public int Status { get; } = status;
}

public sealed record VerifiedGitHubInstallation(
    long AuthorizingUserId,
    string AuthorizingLogin,
    long InstallationId,
    long TargetAccountId,
    string TargetLogin,
    string TargetType,
    string RepositorySelection,
    IReadOnlyDictionary<string, string> Permissions);

// This credential is deliberately ephemeral. Infrastructure creates it on demand and callers must
// keep it in memory only; it is never part of a persistence contract or API response.
public sealed record GitHubInstallationAccess(string Token, DateTime ExpiresAt);
public sealed record GitHubRepositoryDescriptor(long Id, string Owner, string Name, string FullName, bool Private,
    string DefaultBranch, string HtmlUrl);
public sealed record GitHubSourceFile(string Path, string Content, long Size);
public sealed record GitHubRepositorySnapshot(GitHubRepositoryDescriptor Repository, string RevisionSha,
    IReadOnlyDictionary<string, long> Languages, IReadOnlyList<GitHubSourceFile> Files,
    int TreeEntriesInspected, bool TreeTruncated, int CandidateFiles, long FetchedBytes,
    IReadOnlyList<string> Warnings);
public sealed record GitHubConnectionView(bool Connected, string? Login, string? TargetLogin, string? Status,
    DateTime? ConnectedAt);
public sealed record RepositoryView(Guid Id, long GitHubId, string FullName, bool Private, string DefaultBranch,
    string HtmlUrl, bool IncludedForAnalysis, string ScanStatus, Guid? AnalysisJobId, string? LastRevisionSha,
    DateTime? LastScanAt, string CoverageJson);
public sealed record GitHubEvidenceView(Guid Id, Guid RepositoryId, string Repository, string? SkillId,
    string OriginalTerm, string EvidenceType, string Detail, string Strength, decimal ExtractionConfidence,
    string Lifecycle, string RevisionSha, string? SourcePath, string Detector, DateTime ObservedAt);

public interface IGitHubWorkspace
{
    /// <summary>Starts linking the user's GitHub account and returns the URL to visit.</summary>
    Task<Uri> BeginConnectionAsync(string userId, CancellationToken ct);
    /// <summary>Consumes the installation callback state and returns the user authorization URL.</summary>
    Task<Uri> AuthorizeInstallationAsync(string userId, string state, long installationId, string setupAction, CancellationToken ct);
    /// <summary>Verifies the authorization and links the account; returns a further URL when installation is still needed, otherwise null.</summary>
    Task<Uri?> CompleteConnectionAsync(string userId, string state, string code, long? returnedInstallationId, CancellationToken ct);
    /// <summary>Returns the user's GitHub connection status.</summary>
    Task<GitHubConnectionView> StatusAsync(string userId, CancellationToken ct);
    /// <summary>Disconnects the user's GitHub account.</summary>
    Task DisconnectAsync(string userId, CancellationToken ct);
    /// <summary>Lists the user's repositories, optionally synchronizing with GitHub first.</summary>
    Task<IReadOnlyList<RepositoryView>> RepositoriesAsync(string userId, bool synchronize, CancellationToken ct);
    /// <summary>Replaces the set of repositories the user selected for analysis.</summary>
    Task SaveSelectionAsync(string userId, IReadOnlyCollection<long> repositoryIds, CancellationToken ct);
    /// <summary>Includes or excludes one of the user's repositories from analysis.</summary>
    Task SetRepositorySelectionAsync(string userId, long repositoryId, bool include, CancellationToken ct);
    /// <summary>Queues analysis of the selected repositories and returns the job ids.</summary>
    Task<IReadOnlyList<Guid>> ScanAsync(string userId, CancellationToken ct);
    /// <summary>Lists the user's repository evidence.</summary>
    Task<IReadOnlyList<GitHubEvidenceView>> EvidenceAsync(string userId, CancellationToken ct);
}

public interface IGitHubProvider
{
    /// <summary>Builds the app installation URL carrying the state value.</summary>
    Uri BuildInstallationUri(string state);
    /// <summary>Builds the user authorization URL with state and code challenge.</summary>
    Uri BuildAuthorizationUri(string state, string challenge);
    /// <summary>Exchanges the code and returns the user's verified personal installation, or null when there is none to link.</summary>
    Task<VerifiedGitHubInstallation?> VerifyInstallationAsync(string code, string verifier, long? installationId, CancellationToken ct);
    /// <summary>Creates a short-lived installation token, limited to the given repositories when any are listed.</summary>
    Task<GitHubInstallationAccess> CreateInstallationAccessAsync(long installationId,
        IReadOnlyCollection<long> repositoryIds, CancellationToken ct);
    /// <summary>Lists the repositories granted to the installation.</summary>
    Task<IReadOnlyList<GitHubRepositoryDescriptor>> ListRepositoriesAsync(long installationId, CancellationToken ct);
    /// <summary>Reads a size-bounded snapshot of a repository's default branch.</summary>
    Task<GitHubRepositorySnapshot> ReadSnapshotAsync(long installationId, long repositoryId, CancellationToken ct);
    /// <summary>Removes the app installation on GitHub.</summary>
    Task RevokeInstallationAsync(long installationId, CancellationToken ct);
}
