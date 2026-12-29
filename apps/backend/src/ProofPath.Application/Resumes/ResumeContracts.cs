using System.Text.Json;
using System.Text.Json.Serialization;
using ProofPath.Application.Analysis;

namespace ProofPath.Application.Resumes;

public sealed record SourceBlock(string Id, int? Page, string Text);
public sealed record DocumentText(SourceBlock[] Blocks, string[] Warnings);
[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed record FactDraft(string Kind, string Name, string? Organization, string? Detail,
    string? StartDateText, string? EndDateText, string? Status, string SourceBlockId, string Quote);
[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed record SkillDraft(string Term, string Context, string SourceBlockId, string Quote);
[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed record BehaviorDraft(string ThemeKey, string Statement, string SourceBlockId, string Quote);
[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed record ResumeDraft(FactDraft[] Facts, SkillDraft[] Skills, BehaviorDraft[] Behaviors);
public sealed record LlmResumeResult(ResumeDraft Draft, string Model, int InputTokens, int OutputTokens, long DurationMs);
public sealed record ResumeAnalysisResult(DocumentText Source, ResumeDraft Draft, string Model,
    int InputTokens, int OutputTokens, long DurationMs, string PromptVersion = "resume-prompt-v1",
    string SchemaVersion = "resume-schema-v1", string ExtractionVersion = "resume-extraction-v1");
public sealed record ResumeInput(Guid Id, string StorageKey, string ContentType);
public sealed record ResumeSummary(Guid Id, int Version, string FileName, long Length, string Status,
    Guid? AnalysisJobId, DateTime CreatedAt, DateTime? ConfirmedAt, bool Active);
public sealed record ResumeReview(Guid ResumeId, int Revision, ResumeAnalysisResult Machine,
    ResumeDraft Draft, DateTime? ConfirmedAt, bool Active);
public sealed record ResumeUploadResult(Guid Id, Guid AnalysisJobId);
public sealed record ResumeDownload(Stream Content, string ContentType, string FileName);
public sealed class ResumeProblem(string code, int status = 400) : Exception(code)
{
    public string Code { get; } = code;
    public int Status { get; } = status;
}
public interface IDocumentTextExtractor
{
    /// <summary>Checks size, type and structure of an uploaded file and returns its verified content type.</summary>
    string Validate(byte[] content, string fileName, string contentType);
    /// <summary>Extracts text blocks and warnings from a document.</summary>
    DocumentText Extract(byte[] content, string contentType, CancellationToken ct);
}
public interface ILlmProvider
{
    /// <summary>Produces a resume draft from the document text.</summary>
    Task<LlmResumeResult> ExtractResumeAsync(DocumentText source, CancellationToken ct);
}
public interface IResumeInputReader
{
    /// <summary>Returns the stored file details of a candidate's resume, or null when unavailable.</summary>
    Task<ResumeInput?> GetInputAsync(Guid candidateProfileId, Guid resumeId, CancellationToken ct);
}
public interface IResumeWorkspace
{
    /// <summary>Validates, scans and stores a resume, then queues its analysis.</summary>
    Task<ResumeUploadResult> UploadAsync(string userId, string fileName, string contentType, byte[] content, CancellationToken ct);
    /// <summary>Lists the user's resumes.</summary>
    Task<ResumeSummary[]> ListAsync(string userId, CancellationToken ct);
    /// <summary>Returns the file of a user's resume, or null when unavailable.</summary>
    Task<ResumeDownload?> DownloadAsync(string userId, Guid id, CancellationToken ct);
    /// <summary>Returns the review of a user's resume, or null when unavailable.</summary>
    Task<ResumeReview?> ReviewAsync(string userId, Guid id, CancellationToken ct);
    /// <summary>Saves an edited draft against the expected revision.</summary>
    Task<ResumeReview> SaveAsync(string userId, Guid id, int revision, ResumeDraft draft, CancellationToken ct);
    /// <summary>Confirms the reviewed draft at the expected revision.</summary>
    Task ConfirmAsync(string userId, Guid id, int revision, CancellationToken ct);
}
/// <summary>Cleans up abandoned uploads and pending private file deletions.</summary>
public interface IPrivateFileCleanup { Task RunAsync(CancellationToken ct); }

public static class ResumeJson
{
    public static readonly JsonSerializerOptions Options = new(JsonSerializerDefaults.Web)
    {
        UnmappedMemberHandling = JsonUnmappedMemberHandling.Disallow,
        RespectNullableAnnotations = true,
        RespectRequiredConstructorParameters = true,
        Converters = { new JsonStringEnumConverter() }
    };
    /// <summary>Serializes a value with the shared strict options.</summary>
    public static string Serialize<T>(T value) => JsonSerializer.Serialize(value, Options);
    /// <summary>Deserializes with the shared strict options; throws an analysis failure when the result is null.</summary>
    public static T Read<T>(string value) => JsonSerializer.Deserialize<T>(value, Options) ?? throw new AnalysisFailure("INVALID_EXTRACTION", false);
}
