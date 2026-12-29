using System.Net;
using System.Text;
using Microsoft.Extensions.Configuration;
using ProofPath.Application.Analysis;
using ProofPath.Application.Jobs;
using ProofPath.Application.Resumes;
using ProofPath.Infrastructure.Jobs;
using ProofPath.Infrastructure.Resumes;

namespace ProofPath.Api.Tests;

public sealed class OpenAiErrorContractTests
{
    private sealed class Handler(Func<HttpResponseMessage> respond) : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct) => Task.FromResult(respond());
    }
    private const string Refusal = """{"status":"completed","output":[{"type":"message","content":[{"type":"refusal","refusal":"no"}]}]}""";
    private const string NotAnExtraction = """{"status":"completed","output":[{"type":"message","content":[{"type":"output_text","text":"[]"}]}]}""";

    // {0} is the extraction-specific prefix: résumé and job failures keep distinct codes.
    [Theory]
    [InlineData(429, "", "PROVIDER_UNAVAILABLE", true)]
    [InlineData(503, "", "PROVIDER_UNAVAILABLE", true)]
    [InlineData(400, "", "PROVIDER_REQUEST_REJECTED", false)]
    [InlineData(401, "", "PROVIDER_CONFIGURATION_ERROR", true)]
    [InlineData(403, "", "PROVIDER_CONFIGURATION_ERROR", true)]
    [InlineData(200, "not json", "INVALID_{0}EXTRACTION", false)]
    [InlineData(200, "{}", "INVALID_{0}EXTRACTION", false)]
    [InlineData(200, """{"status":"incomplete"}""", "EXTRACTION_INCOMPLETE", false)]
    [InlineData(200, Refusal, "EXTRACTION_REFUSED", false)]
    [InlineData(200, NotAnExtraction, "INVALID_{0}EXTRACTION", false)]
    public async Task BothProvidersMapFailuresToStableCodes(int status, string body, string code, bool retryable)
    {
        foreach (var job in new[] { false, true })
        {
            var failure = await Failure(job, () => new HttpResponseMessage((HttpStatusCode)status) { Content = new StringContent(body, Encoding.UTF8, "application/json") });
            Assert.Equal((string.Format(code, job ? "JOB_" : ""), retryable), (failure.Code, failure.Retryable));
        }
    }

    [Fact]
    public async Task OversizedAndUnreachableResponsesFailSafely()
    {
        foreach (var job in new[] { false, true })
        {
            var oversized = await Failure(job, () => new HttpResponseMessage(HttpStatusCode.OK) { Content = new ByteArrayContent(new byte[2 * 1024 * 1024 + 1]) });
            Assert.Equal(job ? "INVALID_JOB_EXTRACTION" : "INVALID_EXTRACTION", oversized.Code);
            var unreachable = await Failure(job, () => throw new HttpRequestException("private-provider-marker"));
            Assert.Equal(("PROVIDER_UNAVAILABLE", true), (unreachable.Code, unreachable.Retryable));
            var timeout = await Failure(job, () => throw new OperationCanceledException());
            Assert.Equal(("PROVIDER_TIMEOUT", true), (timeout.Code, timeout.Retryable));
        }
    }

    private static Task<AnalysisFailure> Failure(bool job, Func<HttpResponseMessage> respond)
    {
        var http = new HttpClient(new Handler(respond));
        var config = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?> { ["OpenAI:ApiKey"] = "fixture-only" }).Build();
        return Assert.ThrowsAsync<AnalysisFailure>(() => job
            ? new OpenAiJobRequirementProvider(http, config, new ProviderCircuit()).ExtractAsync(new JobDescriptionSource([new("jd-1", "We require C#.")], []), [], default)
            : (Task)new OpenAiResumeProvider(http, config, new ProviderCircuit()).ExtractResumeAsync(new DocumentText([new SourceBlock("p1", 1, "Engineer")], []), default));
    }
}
