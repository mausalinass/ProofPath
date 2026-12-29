using ProofPath.Domain.Entities;

namespace ProofPath.Application.Candidates;

public interface ICandidateProfileStore
{
    /// <summary>Returns the user's profile, or null when none exists.</summary>
    Task<CandidateProfile?> FindByUserAsync(string userId, CancellationToken cancellationToken);
    /// <summary>Creates or updates the user's profile and returns the stored result.</summary>
    Task<CandidateProfile> UpsertAsync(string userId, ProfileInput input, CancellationToken cancellationToken);
}

public sealed record ProfileInput(string? FirstName, string? LastName, string? Headline,
    string? Location, string? WorkAuthorization, string? EducationSummary)
{
    /// <summary>Returns length errors keyed by field name; empty when the input is valid.</summary>
    public Dictionary<string, string[]> Validate()
    {
        var errors = new Dictionary<string, string[]>();
        Check("firstName", FirstName, 100);
        Check("lastName", LastName, 100);
        Check("headline", Headline, 200);
        Check("location", Location, 150);
        Check("workAuthorization", WorkAuthorization, 200);
        Check("educationSummary", EducationSummary, 2000);
        return errors;

        // Adds an error when the value exceeds the limit.
        void Check(string field, string? value, int limit)
        {
            if (value?.Length > limit)
                errors[field] = [$"Use at most {limit} characters."];
        }
    }
}

public sealed record ProfileView(Guid Id, string? FirstName, string? LastName, string? Headline,
    string? Location, string? WorkAuthorization, string? EducationSummary,
    DateTime CreatedAt, DateTime UpdatedAt)
{
    /// <summary>Maps a profile entity to its view.</summary>
    public static ProfileView From(CandidateProfile profile) => new(profile.Id, profile.FirstName,
        profile.LastName, profile.Headline, profile.Location, profile.WorkAuthorization,
        profile.EducationSummary, profile.CreatedAt, profile.UpdatedAt);
}

public sealed class CandidateProfileService(ICandidateProfileStore store)
{
    /// <summary>Returns the user's profile view, or null when none exists.</summary>
    public async Task<ProfileView?> GetAsync(string userId, CancellationToken cancellationToken)
    {
        var profile = await store.FindByUserAsync(userId, cancellationToken);
        return profile is null ? null : ProfileView.From(profile);
    }

    /// <summary>Trims the input, turns blank fields into null, saves it and returns the view.</summary>
    public async Task<ProfileView> SaveAsync(string userId, ProfileInput input, CancellationToken cancellationToken)
    {
        // Trims a value, returning null when blank.
        static string? Clean(string? value) => string.IsNullOrWhiteSpace(value) ? null : value.Trim();
        var normalized = new ProfileInput(Clean(input.FirstName), Clean(input.LastName), Clean(input.Headline),
            Clean(input.Location), Clean(input.WorkAuthorization), Clean(input.EducationSummary));
        return ProfileView.From(await store.UpsertAsync(userId, normalized, cancellationToken));
    }
}
