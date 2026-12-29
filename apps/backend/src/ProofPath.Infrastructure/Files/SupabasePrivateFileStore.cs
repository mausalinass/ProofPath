using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text.Json;
using System.Text.RegularExpressions;
using ProofPath.Application.Files;

namespace ProofPath.Infrastructure.Files;

// Only called after application ownership checks. Never expose the service key or object URL to a browser.
public sealed class SupabasePrivateFileStore : IPrivateFileStore
{
    private readonly HttpClient client;
    private readonly Uri endpoint;
    private readonly string bucket;
    private readonly string serviceKey;

    /// <summary>Validates the project origin, bucket name and server-only key; throws when any is invalid.</summary>
    public SupabasePrivateFileStore(HttpClient client, string projectUrl, string bucket, string serviceKey)
    {
        if (!Uri.TryCreate(projectUrl, UriKind.Absolute, out var uri) || uri.Scheme != "https" ||
            uri.AbsolutePath != "/" || uri.Query.Length != 0 || uri.Fragment.Length != 0 || uri.UserInfo.Length != 0)
            throw new ArgumentException("Configure an HTTPS Supabase project origin.");
        if (!Regex.IsMatch(bucket, "^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$")) throw new ArgumentException("Invalid private bucket name.");
        if (string.IsNullOrWhiteSpace(serviceKey) || serviceKey.StartsWith("sb_publishable_", StringComparison.Ordinal) ||
            (!serviceKey.StartsWith("sb_secret_", StringComparison.Ordinal) && serviceKey.Count(c => c == '.') != 2))
            throw new ArgumentException("Configure a server-only Supabase secret key or legacy service-role JWT.");
        this.client = client; this.bucket = bucket; this.serviceKey = serviceKey;
        endpoint = new Uri(uri, "storage/v1/");
    }

    /// <summary>Maps a key to its object name; throws for a malformed key.</summary>
    private static string ObjectKey(string key)
    {
        if (key.Length != 32 || !Guid.TryParseExact(key, "N", out _)) throw new ArgumentException("Invalid private file key.");
        return "resumes/" + key;
    }

    /// <summary>Builds an authenticated storage request.</summary>
    private HttpRequestMessage Request(HttpMethod method, string path, HttpContent? content = null)
    {
        var request = new HttpRequestMessage(method, new Uri(endpoint, path)) { Content = content };
        // Opaque sb_secret keys are NOT JWTs; putting them in Bearer causes Invalid JWT.
        if (!serviceKey.StartsWith("sb_secret_", StringComparison.Ordinal))
            request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", serviceKey);
        request.Headers.Add("apikey", serviceKey);
        return request;
    }

    /// <summary>Throws unless the bucket is private and not versioned.</summary>
    private async Task VerifyPrivateBucket(CancellationToken ct)
    {
        using var request = Request(HttpMethod.Get, "bucket/" + bucket);
        using var response = await client.SendAsync(request, ct);
        if (!response.IsSuccessStatusCode) throw new IOException("Private storage configuration could not be verified.");
        using var json = JsonDocument.Parse(await response.Content.ReadAsStringAsync(ct));
        if (!json.RootElement.TryGetProperty("public", out var publicFlag) || publicFlag.ValueKind != JsonValueKind.False)
            throw new InvalidOperationException("Storage bucket must be private.");
        // Historical file versions are separate immutable object keys, not overwrites.
        foreach (var field in new[] { "versioning", "versioning_enabled" })
            if (json.RootElement.TryGetProperty(field, out var versioned) && versioned.ValueKind == JsonValueKind.True)
                throw new InvalidOperationException("Disable bucket versioning for the reviewed private-object deletion contract.");
    }

    /// <summary>Buffers a stream in memory, throwing when it exceeds the size limit.</summary>
    private static async Task<MemoryStream> ReadBounded(Stream source, CancellationToken ct)
    {
        var bytes = new MemoryStream();
        try
        {
            var buffer = new byte[32768]; int count;
            while ((count = await source.ReadAsync(buffer, ct)) > 0)
            {
                if (bytes.Length + count > ResumeLimits.MaxBytes) throw new PrivateFileTooLargeException();
                bytes.Write(buffer, 0, count);
            }
            bytes.Position = 0; return bytes;
        }
        catch { bytes.Dispose(); throw; }
    }

    /// <inheritdoc />
    public Task<StoredPrivateFile> PutAsync(Stream content, CancellationToken ct) => PutAsync(Guid.NewGuid().ToString("N"), content, ct);
    /// <summary>Uploads an object of bounded size to the private bucket without overwriting.</summary>
    public async Task<StoredPrivateFile> PutAsync(string key, Stream content, CancellationToken ct)
    {
        var objectKey = ObjectKey(key);
        using var bytes = await ReadBounded(content, ct);
        var hash = Convert.ToHexString(SHA256.HashData(bytes.ToArray()));
        await VerifyPrivateBucket(ct);
        using var request = Request(HttpMethod.Post, "object/" + bucket + "/" + objectKey, new ByteArrayContent(bytes.ToArray()));
        request.Content!.Headers.ContentType = new MediaTypeHeaderValue("application/octet-stream");
        request.Headers.Add("x-upsert", "false");
        using var response = await client.SendAsync(request, ct);
        if (!response.IsSuccessStatusCode) throw new IOException("Private file upload failed; existing objects are never overwritten.");
        return new StoredPrivateFile(key, bytes.Length, hash);
    }

    /// <summary>Returns the object's content, or null when it does not exist.</summary>
    public async Task<Stream?> OpenReadAsync(string key, CancellationToken ct)
    {
        var objectKey = ObjectKey(key); await VerifyPrivateBucket(ct);
        using var request = Request(HttpMethod.Get, "object/authenticated/" + bucket + "/" + objectKey);
        using var response = await client.SendAsync(request, HttpCompletionOption.ResponseHeadersRead, ct);
        if (response.StatusCode == HttpStatusCode.NotFound) return null;
        if (!response.IsSuccessStatusCode) throw new IOException("Private file read failed.");
        await using var source = await response.Content.ReadAsStreamAsync(ct);
        return await ReadBounded(source, ct);
    }

    /// <summary>Deletes the object; throws when deletion fails so it can be retried.</summary>
    public async Task DeleteAsync(string key, CancellationToken ct)
    {
        var objectKey = ObjectKey(key); await VerifyPrivateBucket(ct);
        using var request = Request(HttpMethod.Delete, "object/" + bucket, JsonContent.Create(new { prefixes = new[] { objectKey } }));
        using var response = await client.SendAsync(request, ct);
        if (!response.IsSuccessStatusCode) throw new IOException("Private file deletion failed and must be retried.");
    }
}
