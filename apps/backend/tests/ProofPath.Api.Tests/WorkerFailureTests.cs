using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Logging;
using ProofPath.Application.Analysis;
using ProofPath.Domain.Entities;
using ProofPath.Infrastructure.Identity;
using ProofPath.Infrastructure.Persistence;

namespace ProofPath.Api.Tests;

[Collection("PostgreSQL API")]
public sealed class WorkerFailureTests(ApiFixture fixture)
{
    private sealed class FailingHandler(Exception error) : IAnalysisHandler
    {
        public AnalysisKind Kind => AnalysisKind.Resume;
        public Task<AnalysisOutput> ProcessAsync(AnalysisLease lease, CancellationToken ct) => Task.FromException<AnalysisOutput>(error);
    }

    private sealed class CaptureLogger : ILogger<ProofPath.Worker.Worker>
    {
        public System.Collections.Concurrent.ConcurrentQueue<string> Lines { get; } = new();
        public IDisposable? BeginScope<TState>(TState state) where TState : notnull => null;
        public bool IsEnabled(LogLevel level) => true;
        public void Log<TState>(LogLevel level, EventId id, TState state, Exception? exception, Func<TState, Exception?, string> formatter) =>
            Lines.Enqueue(formatter(state, exception) + exception);
    }

    [Theory]
    [InlineData("unexpected", "ANALYSIS_FAILED")]
    [InlineData("known", "INVALID_EXTRACTION")]
    [InlineData("missing", "HANDLER_NOT_CONFIGURED")]
    public async Task PermanentFailuresAreRecordedWithASanitizedCode(string scenario, string expectedCode)
    {
        await using var factory = fixture.Factory.WithWebHostBuilder(builder => builder.ConfigureServices(services =>
        {
            services.RemoveAll<IAnalysisHandler>();
            if (scenario != "missing") services.AddSingleton<IAnalysisHandler>(new FailingHandler(scenario == "known"
                ? new AnalysisFailure("INVALID_EXTRACTION", false) : new InvalidOperationException("private-content-marker")));
        }));
        await using var scope = factory.Services.CreateAsyncScope(); var db = scope.ServiceProvider.GetRequiredService<ProofPathDbContext>();
        await db.AnalysisJobs.ExecuteDeleteAsync();
        var owner = Guid.NewGuid().ToString();
        db.Users.Add(new ApplicationUser { Id = owner, UserName = owner, NormalizedUserName = owner.ToUpperInvariant() });
        db.CandidateProfiles.Add(new CandidateProfile { Id = Guid.NewGuid(), UserId = owner, CreatedAt = DateTime.UtcNow, UpdatedAt = DateTime.UtcNow });
        await db.SaveChangesAsync();
        var queue = scope.ServiceProvider.GetRequiredService<IAnalysisQueue>();
        var id = await queue.EnqueueAsync(owner, AnalysisKind.Resume, Guid.NewGuid(), "failure-test", default);
        var logger = new CaptureLogger();
        using var worker = new ProofPath.Worker.Worker(factory.Services.GetRequiredService<IServiceScopeFactory>(), logger);
        await worker.StartAsync(default);
        try
        {
            using var deadline = new CancellationTokenSource(TimeSpan.FromSeconds(10));
            AnalysisStatus status;
            while ((status = (await queue.GetAsync(owner, id, default))!).State != AnalysisState.Failed) await Task.Delay(50, deadline.Token);
            Assert.Equal(expectedCode, status.ErrorCode); Assert.False(status.Retryable); Assert.Equal(1, status.Attempts);
            // Unexpected failures leave the error type in the log, never its message.
            Assert.Equal(scenario == "unexpected", logger.Lines.Any(line => line.Contains(nameof(InvalidOperationException))));
            Assert.DoesNotContain(logger.Lines, line => line.Contains("private-content-marker"));
        }
        finally { await worker.StopAsync(default); }
    }
}
