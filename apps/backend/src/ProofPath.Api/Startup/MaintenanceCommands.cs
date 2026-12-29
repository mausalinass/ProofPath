using Microsoft.EntityFrameworkCore;
using ProofPath.Api.Production;
using ProofPath.Infrastructure.Persistence;

namespace ProofPath.Api.Startup;

internal static class MaintenanceCommands
{
    /// <summary>Runs the one-off operator command named in the arguments; returns false when the API should start normally.</summary>
    public static async Task<bool> TryRunAsync(WebApplication app, IConfiguration configuration, string[] args)
    {
        if (args.Contains("--prepare-key-protection-sql", StringComparer.OrdinalIgnoreCase))
        {
            await KeyRingProtection.PrepareStagingSqlAsync(app.Services, configuration, app.Environment);
            return true;
        }
        if (args.Contains("--sync-synthetic-test-a-password", StringComparer.OrdinalIgnoreCase))
        {
            await SyntheticStagingAccounts.SyncTestAPasswordAsync(app.Services, configuration, app.Environment);
            Console.WriteLine("Test A password synchronized. Existing data preserved; Test B unchanged. No credentials printed.");
            return true;
        }
        if (args.Contains("--sync-synthetic-test-b-password", StringComparer.OrdinalIgnoreCase))
        {
            await SyntheticStagingAccounts.SyncTestBPasswordAsync(app.Services, configuration, app.Environment);
            Console.WriteLine("Test B password synchronized. Existing data preserved; Test A unchanged. No credentials printed.");
            return true;
        }
        if (args.Contains("--migrate", StringComparer.OrdinalIgnoreCase))
        {
            await using var scope = app.Services.CreateAsyncScope();
            await scope.ServiceProvider.GetRequiredService<ProofPathDbContext>().Database.MigrateAsync();
            return true;
        }
        if (args.Contains("--seed-synthetic-staging", StringComparer.OrdinalIgnoreCase))
        {
            await SyntheticStagingAccounts.ProvisionAsync(app.Services, configuration, app.Environment);
            Console.WriteLine("Two synthetic staging accounts are ready. Credentials were not printed.");
            return true;
        }
        return false;
    }
}
