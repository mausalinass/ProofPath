using System.Security.Cryptography;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Npgsql;
using ProofPath.Infrastructure.Persistence;

// This tool has no migration, seed, deletion or production mode. Credentials arrive
// through redirected stdin, never arguments, environment variables or a saved file.
const string host = "aws-0-us-west-2.pooler.supabase.com";
const string project = "mwpnhippwihxdkggdlko";
const string certificateHash = "700723581420DD1AC98FD7E9AC529F0EF210EADCAF87FC868A3AD7D114C2F3B7";
var report = new Dictionary<string, object?>
{
    ["project"] = project, ["environment"] = "staging", ["host"] = host,
    ["checkedAtUtc"] = DateTimeOffset.UtcNow, ["credentialsSaved"] = false,
    ["httpJourneyTested"] = false, ["databaseAuthenticationTested"] = false, ["result"] = "failed"
};
var stage = "input";
var results = new Dictionary<string, Dictionary<string, bool>>();
try
{
    if (args.Length != 1 || !Path.IsPathFullyQualified(args[0])) throw new InvalidOperationException();
    var certificatePath = args[0];
    var hash = Convert.ToHexString(SHA256.HashData(await File.ReadAllBytesAsync(certificatePath)));
    if (hash != certificateHash) throw new InvalidOperationException("Certificate mismatch");
    using var input = JsonDocument.Parse(await Console.In.ReadLineAsync() ?? "{}");
    foreach (var role in new[] { "progress_api", "progress_worker" })
    {
        stage = role + ":authenticate";
        if (!input.RootElement.TryGetProperty(role, out var secret) ||
            string.IsNullOrWhiteSpace(secret.GetString())) throw new InvalidOperationException();
        var settings = new NpgsqlConnectionStringBuilder
        {
            Host = host, Port = 5432, Database = "postgres", Username = role + "." + project,
            Password = secret.GetString(), SslMode = SslMode.VerifyFull, RootCertificate = certificatePath,
            Pooling = true, MaxPoolSize = 1, MinPoolSize = 0, Timeout = 15, CommandTimeout = 20,
            IncludeErrorDetail = false, ApplicationName = "progress-staging-readonly-probe"
        };
        var configuration = new ConfigurationBuilder().AddInMemoryCollection(
            new Dictionary<string, string?> { ["ConnectionStrings:DefaultConnection"] = settings.ConnectionString }).Build();
        var connectionString = DatabaseConfiguration.Resolve(configuration);
        var checks = new Dictionary<string, bool>();
        results[role] = checks;
        await using (var connection = new NpgsqlConnection(connectionString))
        {
            await connection.OpenAsync();
            checks["passwordAuthenticationAndVerifyFullTls"] = true;
            stage = role + ":permissions";
            await using (var identity = new NpgsqlCommand("""
                SELECT current_user = @role AND rolcanlogin AND NOT rolsuper AND NOT rolcreatedb
                  AND NOT rolcreaterole AND NOT rolbypassrls AND NOT rolreplication
                  AND NOT has_schema_privilege(current_user,'public','CREATE')
                  AND NOT EXISTS(SELECT FROM pg_tables WHERE schemaname='public' AND tableowner=current_user)
                FROM pg_roles WHERE rolname=current_user
                """, connection))
            {
                identity.Parameters.AddWithValue("role", role);
                checks["restrictedIdentity"] = Equals(await identity.ExecuteScalarAsync(), true);
            }
            await using (var membership = new NpgsqlCommand("""
                SELECT count(*)=1 AND bool_and(parent.rolname=@expected)
                FROM pg_auth_members m JOIN pg_roles parent ON parent.oid=m.roleid
                WHERE m.member=current_user::regrole
                """, connection))
            {
                membership.Parameters.AddWithValue("expected", role == "progress_api" ? "proofpath_api_runtime" : "proofpath_worker_runtime");
                checks["onlyExpectedRoleInherited"] = Equals(await membership.ExecuteScalarAsync(), true);
            }
            await using (var rls = new NpgsqlCommand("SELECT count(*)=37 AND bool_and(rowsecurity) FROM pg_tables WHERE schemaname='public'", connection))
                checks["all37TablesProtectedByRls"] = Equals(await rls.ExecuteScalarAsync(), true);
            if (role == "progress_api")
            {
                await using (var tenant = new NpgsqlCommand("SELECT set_config('proofpath.user_id','',false)", connection))
                    await tenant.ExecuteScalarAsync();
                await using (var database = new ProofPathDbContext(new DbContextOptionsBuilder<ProofPathDbContext>().UseNpgsql(connection).Options))
                {
                    checks["efProfilesHiddenWithoutTenant"] = await database.CandidateProfiles.CountAsync() == 0;
                    checks["efReposHiddenWithoutTenant"] = await database.Repositories.CountAsync() == 0;
                    checks["efResumesHiddenWithoutTenant"] = await database.Resumes.CountAsync() == 0;
                    checks["efJobsHiddenWithoutTenant"] = await database.Jobs.CountAsync() == 0;
                    checks["efMatchesHiddenWithoutTenant"] = await database.MatchResults.CountAsync() == 0;
                    checks["efCatalogReadable"] = await database.Skills.AnyAsync();
                }
                checks["schemaHistoryDenied"] = await Denied(connection, "SELECT 1 FROM public.\"__EFMigrationsHistory\" LIMIT 1");
                await using var setTenant = new NpgsqlCommand("SELECT set_config('proofpath.user_id','staging-probe-no-user',false)", connection);
                await setTenant.ExecuteScalarAsync();
            }
            else
            {
                checks["identityReadDenied"] = await Denied(connection, "SELECT 1 FROM public.\"AspNetUsers\" LIMIT 1");
                checks["keyReadDenied"] = await Denied(connection, "SELECT 1 FROM public.\"DataProtectionKeys\" LIMIT 1");
                await using var database = new ProofPathDbContext(new DbContextOptionsBuilder<ProofPathDbContext>().UseNpgsql(connection).Options);
                _ = await database.AnalysisJobs.AnyAsync();
                checks["efQueueReadableWithoutConsumption"] = true;
            }
        }
        if (role == "progress_api")
        {
            stage = role + ":pool-reset";
            await using var reused = new NpgsqlConnection(connectionString);
            await reused.OpenAsync();
            await using var context = new NpgsqlCommand("SELECT coalesce(current_setting('proofpath.user_id',true),'')=''", reused);
            checks["pooledTenantContextReset"] = Equals(await context.ExecuteScalarAsync(), true);
        }
        if (checks.Values.Any(value => !value)) throw new InvalidOperationException("Permission assertion failed");
    }
    report["result"] = "passed";
    report["databaseAuthenticationTested"] = true;
}
catch (Exception exception)
{
    // Never serialize exception messages, stack traces, connection strings or input.
    report["failedStage"] = stage;
    report["errorType"] = exception.GetType().Name;
    if (exception is PostgresException postgres) report["sqlState"] = postgres.SqlState;
}
finally
{
    NpgsqlConnection.ClearAllPools();
    report["checks"] = results;
}
Console.WriteLine(JsonSerializer.Serialize(report));
return Equals(report["result"], "passed") ? 0 : 1;

static async Task<bool> Denied(NpgsqlConnection connection, string query)
{
    try
    {
        await using var command = new NpgsqlCommand(query, connection);
        await command.ExecuteScalarAsync();
        return false;
    }
    catch (PostgresException exception) when (exception.SqlState == PostgresErrorCodes.InsufficientPrivilege)
    {
        return true;
    }
}
