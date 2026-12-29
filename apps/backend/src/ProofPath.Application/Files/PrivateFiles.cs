namespace ProofPath.Application.Files;

public static class ResumeLimits
{
    public const long MaxBytes = 10 * 1024 * 1024;
}

public sealed record StoredPrivateFile(string Key, long Length, string Sha256);
public interface IPrivateFileStore
{
    /// <summary>Stores content under a new opaque key and returns its key, length and SHA-256.</summary>
    Task<StoredPrivateFile> PutAsync(Stream content, CancellationToken ct);
    /// <summary>Stores content under the given key and returns its key, length and SHA-256.</summary>
    Task<StoredPrivateFile> PutAsync(string key, Stream content, CancellationToken ct);
    /// <summary>Opens the stored file for reading, or returns null when it does not exist.</summary>
    Task<Stream?> OpenReadAsync(string key, CancellationToken ct);
    /// <summary>Deletes the stored file.</summary>
    Task DeleteAsync(string key, CancellationToken ct);
}

public sealed class PrivateFileTooLargeException() : Exception("Resume exceeds the 10 MB limit.");
