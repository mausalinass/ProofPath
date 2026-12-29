using System.Diagnostics;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.Extensions.Configuration;
using ProofPath.Application.Analysis;
using ProofPath.Application.Resumes;
using ProofPath.Infrastructure.Resumes;

namespace ProofPath.Infrastructure.OpenAi;

/// <summary>What varies between extractions: prompt, schema, output limit and the code reported for unusable output.</summary>
internal sealed record ExtractionRequest(string Instructions, string Input, string SchemaName, JsonObject Schema,
    string MaxOutputTokensKey, string InvalidOutputCode);

internal sealed record ExtractionResult<T>(T Draft, string Model, int InputTokens, int OutputTokens, long ElapsedMilliseconds);

internal static class OpenAiStructuredExtraction
{
    private const int MaxResponseBytes = 2 * 1024 * 1024;

    /// <summary>
    /// Runs one structured extraction without provider-side storage and returns the validated draft.
    /// Every failure becomes a sanitized analysis failure; provider content is never exposed.
    /// </summary>
    public static async Task<ExtractionResult<T>> RunAsync<T>(HttpClient client, IConfiguration configuration, ProviderCircuit circuit,
        ExtractionRequest extraction, Action<T> validate, CancellationToken ct)
    {
        var key = configuration["OpenAI:ApiKey"];
        if (string.IsNullOrWhiteSpace(key)) throw new AnalysisFailure("PROVIDER_NOT_CONFIGURED", true);
        if (circuit.IsOpen) throw new AnalysisFailure("PROVIDER_CIRCUIT_OPEN", true);
        var model = configuration["OpenAI:Model"] ?? OpenAiExtractionDefaults.Model;
        var effort = configuration["OpenAI:ReasoningEffort"] ?? OpenAiExtractionDefaults.ReasoningEffort;
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(ct);
        timeout.CancelAfter(TimeSpan.FromSeconds(configuration.GetValue("OpenAI:TimeoutSeconds", 150)));
        using var request = new HttpRequestMessage(HttpMethod.Post, "https://api.openai.com/v1/responses");
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", key);
        request.Content = JsonContent.Create(new
        {
            model,
            reasoning = new { effort },
            store = false,
            max_output_tokens = configuration.GetValue(extraction.MaxOutputTokensKey, 12000),
            instructions = extraction.Instructions,
            input = extraction.Input,
            text = new { format = new { type = "json_schema", name = extraction.SchemaName, strict = true, schema = extraction.Schema } }
        });
        var timer = Stopwatch.StartNew();
        try
        {
            using var response = await client.SendAsync(request, HttpCompletionOption.ResponseHeadersRead, timeout.Token);
            if (!response.IsSuccessStatusCode) throw Rejected(response.StatusCode, circuit);
            using var json = JsonDocument.Parse(await ReadBoundedAsync(response, extraction.InvalidOutputCode, timeout.Token));
            var root = json.RootElement;
            var draft = ResumeJson.Read<T>(OutputText(root));
            validate(draft);
            var usage = root.GetProperty("usage"); circuit.Success();
            var reportedModel = root.TryGetProperty("model", out var responseModel) ? responseModel.GetString() ?? model : model;
            return new(draft, reportedModel, usage.GetProperty("input_tokens").GetInt32(), usage.GetProperty("output_tokens").GetInt32(), timer.ElapsedMilliseconds);
        }
        catch (OperationCanceledException) when (!ct.IsCancellationRequested) { circuit.Failure(); throw new AnalysisFailure("PROVIDER_TIMEOUT", true); }
        catch (HttpRequestException) { circuit.Failure(); throw new AnalysisFailure("PROVIDER_UNAVAILABLE", true); }
        catch (Exception error) when (error is JsonException or KeyNotFoundException or InvalidOperationException)
        { throw new AnalysisFailure(extraction.InvalidOutputCode, false); }
    }

    /// <summary>Classifies an error status; only rate limits and server errors count against the circuit.</summary>
    private static AnalysisFailure Rejected(HttpStatusCode status, ProviderCircuit circuit)
    {
        // Retryable so that users can continue once the credential is fixed; the queue still stops after three attempts.
        if (status is HttpStatusCode.Unauthorized or HttpStatusCode.Forbidden) return new AnalysisFailure("PROVIDER_CONFIGURATION_ERROR", true);
        if (status != HttpStatusCode.TooManyRequests && (int)status < 500) return new AnalysisFailure("PROVIDER_REQUEST_REJECTED", false);
        circuit.Failure();
        return new AnalysisFailure("PROVIDER_UNAVAILABLE", true);
    }

    /// <summary>Reads the response body, refusing anything over the size limit.</summary>
    private static async Task<byte[]> ReadBoundedAsync(HttpResponseMessage response, string invalidOutputCode, CancellationToken ct)
    {
        await using var stream = await response.Content.ReadAsStreamAsync(ct);
        using var bytes = new MemoryStream(); var buffer = new byte[32768]; int count;
        while ((count = await stream.ReadAsync(buffer, ct)) > 0)
        {
            if (bytes.Length + count > MaxResponseBytes) throw new AnalysisFailure(invalidOutputCode, false);
            bytes.Write(buffer, 0, count);
        }
        return bytes.ToArray();
    }

    /// <summary>Returns the text of a completed response; throws when it is incomplete or the model refused.</summary>
    private static string OutputText(JsonElement root)
    {
        if (root.GetProperty("status").GetString() != "completed") throw new AnalysisFailure("EXTRACTION_INCOMPLETE", false);
        var contents = root.GetProperty("output").EnumerateArray().Where(item => item.GetProperty("type").GetString() == "message")
            .SelectMany(item => item.GetProperty("content").EnumerateArray()).ToArray();
        if (contents.Any(item => item.GetProperty("type").GetString() == "refusal")) throw new AnalysisFailure("EXTRACTION_REFUSED", false);
        return string.Concat(contents.Where(item => item.GetProperty("type").GetString() == "output_text").Select(item => item.GetProperty("text").GetString()));
    }
}
