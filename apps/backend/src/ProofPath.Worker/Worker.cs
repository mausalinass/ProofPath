using ProofPath.Application.Analysis;
using ProofPath.Application.Resumes;

namespace ProofPath.Worker;

public sealed class Worker(IServiceScopeFactory scopes, ILogger<Worker> logger) : BackgroundService
{
    /// <summary>Cleans up private files and processes queued analyses one at a time until shutdown.</summary>
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                using var scope = scopes.CreateScope();
                await scope.ServiceProvider.GetRequiredService<IPrivateFileCleanup>().RunAsync(stoppingToken);
                var queue = scope.ServiceProvider.GetRequiredService<IAnalysisQueue>();
                var lease = await queue.ClaimAsync(stoppingToken);
                if (lease is null) { await Task.Delay(TimeSpan.FromSeconds(2), stoppingToken); continue; }
                var handler = scope.ServiceProvider.GetServices<IAnalysisHandler>().SingleOrDefault(item => item.Kind == lease.Kind);
                if (handler is null)
                {
                    await queue.FailAsync(lease, "HANDLER_NOT_CONFIGURED", false, stoppingToken);
                    continue;
                }
                using var timeout = CancellationTokenSource.CreateLinkedTokenSource(stoppingToken);
                using var logScope = logger.BeginScope("AnalysisJob={JobId} Attempt={Attempt}", lease.Id, lease.Attempt);
                timeout.CancelAfter(TimeSpan.FromMinutes(4));
                var monitor = MonitorLeaseAsync(lease, timeout);
                try
                {
                    if (!await queue.IsCurrentAsync(lease, timeout.Token)) continue;
                    var output = await handler.ProcessAsync(lease, timeout.Token);
                    await queue.CompleteAsync(lease, output, stoppingToken);
                }
                catch (AnalysisFailure failure)
                {
                    if (lease.Kind == ProofPath.Domain.Entities.AnalysisKind.Repository)
                        logger.LogWarning("Repository analysis failed: code={Code} retryable={Retryable}", failure.Code, failure.Retryable);
                    await queue.FailAsync(lease, failure.Code, failure.Retryable, stoppingToken, failure.RetryNotBefore);
                }
                catch (OperationCanceledException) when (!stoppingToken.IsCancellationRequested)
                {
                    await queue.FailAsync(lease, "ANALYSIS_TIMEOUT", true, stoppingToken);
                }
                catch (Exception error) when (!stoppingToken.IsCancellationRequested)
                {
                    // Only the type: messages may contain private contents.
                    logger.LogError("Analysis failed unexpectedly: kind={Kind} error={ErrorType}", lease.Kind, error.GetType().Name);
                    await queue.FailAsync(lease, "ANALYSIS_FAILED", false, stoppingToken);
                }
                finally { await timeout.CancelAsync(); await monitor; }
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested) { break; }
            catch (Exception error)
            {
                // Do not log provider/database payloads that may contain private contents or credentials.
                logger.LogWarning("Analysis queue unavailable; retrying. error={ErrorType}", error.GetType().Name);
                await Task.Delay(TimeSpan.FromSeconds(10), stoppingToken);
            }
        }
    }

    /// <summary>Cancels the running analysis as soon as its lease is no longer current.</summary>
    private async Task MonitorLeaseAsync(AnalysisLease lease, CancellationTokenSource work)
    {
        try
        {
            using var timer = new PeriodicTimer(TimeSpan.FromSeconds(2));
            while (await timer.WaitForNextTickAsync(work.Token))
            {
                // A separate scope avoids concurrent operations on the handler's EF context.
                using var scope = scopes.CreateScope();
                if (await scope.ServiceProvider.GetRequiredService<IAnalysisQueue>().IsCurrentAsync(lease, work.Token)) continue;
                await work.CancelAsync(); return;
            }
        }
        catch (OperationCanceledException) when (work.IsCancellationRequested) { }
        catch (Exception) { await work.CancelAsync(); }
    }
}
