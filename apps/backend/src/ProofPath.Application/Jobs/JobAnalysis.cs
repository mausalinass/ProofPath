using ProofPath.Application.Analysis;
using ProofPath.Application.Resumes;
using ProofPath.Domain.Entities;

namespace ProofPath.Application.Jobs;

public static class JobDescriptionPreprocessor
{
    /// <summary>Splits a job description into numbered non-empty lines (first 500 only, with a warning); throws when there are none.</summary>
    public static JobDescriptionSource Extract(string description)
    {
        var all = description.Replace("\r\n", "\n", StringComparison.Ordinal).Replace('\r', '\n')
            .Split('\n').Select(line => line.Trim()).Where(line => line.Length > 0).ToArray();
        var lines = all.Take(500).Select((line, index) => new JobSourceBlock($"jd-{index + 1}", line)).ToArray();
        if (lines.Length == 0) throw new AnalysisFailure("JOB_DESCRIPTION_INVALID", false);
        var warnings = all.Length > 500 ? new[] { "Only the first 500 non-empty lines were analyzed." } : [];
        return new(lines, warnings);
    }
}

public static class JobRequirementValidation
{
    private static readonly HashSet<string> Themes = new(ResumeValidation.Themes, StringComparer.Ordinal);
    /// <summary>Throws unless every requirement is well formed and quotes its source block; machine drafts must also use the original wording.</summary>
    public static void Validate(JobRequirementDraftSet draft, JobDescriptionSource source, bool machine)
    {
        if (draft?.Requirements is null || draft.Requirements.Length is 0 or > 300) Fail();
        var blocks = source.Blocks.ToDictionary(block => block.Id, block => block.Text);
        var keys = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var item in draft.Requirements)
        {
            if (item is null) Fail();
            if (string.IsNullOrWhiteSpace(item.SourceBlockId)) Fail();
            if (!blocks.TryGetValue(item.SourceBlockId, out var block)) Fail();
            if (string.IsNullOrWhiteSpace(item.Key) || !keys.Add(item.Key) ||
                string.IsNullOrWhiteSpace(item.OriginalWording) || item.OriginalWording.Length > 4000 ||
                string.IsNullOrWhiteSpace(item.Quote) || !block.Contains(item.Quote, StringComparison.Ordinal) ||
                item.Qualifiers is null || item.Qualifiers.Length > 20 ||
                item.Qualifiers.Any(value => string.IsNullOrWhiteSpace(value) || value.Length > 500) ||
                item.State == RequirementState.Confirmed) Fail();
            // Both fields must be grounded in the cited source block. The quote may be a concise
            // excerpt while originalWording preserves a separate exact phrase from the same line.
            if (machine && !block.Contains(item.OriginalWording, StringComparison.OrdinalIgnoreCase)) Fail();
            if (item.Category == RequirementCategory.TechnicalSkill && string.IsNullOrWhiteSpace(item.SkillTerm)) Fail();
            if (item.Category != RequirementCategory.TechnicalSkill && (item.SkillTerm is not null || item.SkillId is not null ||
                item.NormalizationStatus != RequirementNormalizationStatus.NotApplicable)) Fail();
            if (item.Category == RequirementCategory.Behavioral && (item.BehavioralThemeKey is null || !Themes.Contains(item.BehavioralThemeKey))) Fail();
            if (item.Category != RequirementCategory.Behavioral && item.BehavioralThemeKey is not null) Fail();
            if (item.GroupType == RequirementGroupType.None && item.GroupKey is not null ||
                item.GroupType != RequirementGroupType.None && string.IsNullOrWhiteSpace(item.GroupKey)) Fail();
        }
    }
    /// <summary>Throws the non-retryable invalid job extraction failure.</summary>
    [System.Diagnostics.CodeAnalysis.DoesNotReturn]
    private static void Fail() => throw new AnalysisFailure("INVALID_JOB_EXTRACTION", false);
}

public sealed class JobAnalysisHandler(IJobInputReader inputs, IJobRequirementProvider provider,
    IJobRequirementNormalizer normalizer) : IAnalysisHandler
{
    public AnalysisKind Kind => AnalysisKind.JobDescription;
    /// <summary>Extracts, validates and normalizes requirements for the leased job; fails when the job is gone or its version changed.</summary>
    public async Task<AnalysisOutput> ProcessAsync(AnalysisLease lease, CancellationToken ct)
    {
        var input = await inputs.GetInputAsync(lease.CandidateProfileId, lease.ResourceId, ct)
            ?? throw new AnalysisFailure("RESOURCE_REMOVED", false);
        if (lease.InputVersion != $"job-description-v{input.Version}") throw new AnalysisFailure("RESOURCE_CHANGED", false);
        var source = JobDescriptionPreprocessor.Extract(input.Description);
        var result = await provider.ExtractAsync(source, await normalizer.CatalogAsync(ct), ct);
        JobRequirementValidation.Validate(result.Draft, source, machine: true);
        var normalized = await normalizer.NormalizeAsync(result.Draft, ct);
        JobRequirementValidation.Validate(normalized, source, machine: true);
        var analysis = new JobAnalysisResult(source, normalized, result.Model, result.InputTokens, result.OutputTokens,
            result.DurationMs, PromptVersion: "job-prompt-v2");
        return new(ResumeJson.Serialize(analysis), source.Warnings.Length > 0);
    }
}
