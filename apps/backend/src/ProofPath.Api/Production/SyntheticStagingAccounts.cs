using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using ProofPath.Application.Candidates;
using ProofPath.Infrastructure.Identity;
using ProofPath.Infrastructure.Persistence;

namespace ProofPath.Api.Production;

public static class SyntheticStagingAccounts
{
    public const string TestAEmail = "progress-test-a@example.test";
    public const string TestBEmail = "progress-test-b@example.test";

    // Explicit operator-only rotation. Never invoked by seeding or an HTTP route.
    public static Task SyncTestAPasswordAsync(IServiceProvider services, IConfiguration config, IHostEnvironment environment)
        => SyncPasswordAsync(services, config, environment, "A", TestAEmail, TestBEmail);

    /// <summary>Sets the configured password of synthetic account B, keeping its data and account A unchanged.</summary>
    public static Task SyncTestBPasswordAsync(IServiceProvider services, IConfiguration config, IHostEnvironment environment)
        => SyncPasswordAsync(services, config, environment, "B", TestBEmail, TestAEmail);

    /// <summary>Sets one synthetic account's password in a transaction that rolls back if any other data changes.</summary>
    private static async Task SyncPasswordAsync(IServiceProvider services, IConfiguration config, IHostEnvironment environment,
        string label, string email, string otherEmail)
    {
        if (environment.EnvironmentName != "Staging" || config["Deployment:EnvironmentName"] != "staging" ||
            config["Deployment:Platform"] != "Codespaces" || !config.GetValue<bool>("Deployment:SyntheticDataOnly") ||
            !config.GetValue<bool>($"SyntheticAccounts:SyncTest{label}PasswordConfirmed"))
            throw new InvalidOperationException("Password synchronization requires explicitly confirmed synthetic Codespaces staging.");
        var password = config[$"SyntheticAccounts:{label}:Password"] ?? "";
        if (password.Length is < 16 or > 256 || password.IndexOfAny(['\r', '\n', '\0']) >= 0)
            throw new InvalidOperationException("The private synthetic password does not meet the required policy.");
        await using var scope = services.CreateAsyncScope();
        var database = scope.ServiceProvider.GetRequiredService<ProofPathDbContext>();
        var users = scope.ServiceProvider.GetRequiredService<UserManager<ApplicationUser>>();
        await using var transaction = await database.Database.BeginTransactionAsync();
        var user = await users.FindByEmailAsync(email)
            ?? throw new InvalidOperationException($"Test {label} must already exist; no account was created.");
        _ = await database.Users.FromSqlInterpolated($"""SELECT * FROM "AspNetUsers" WHERE "Id" = {user.Id} FOR UPDATE""").SingleAsync();
        var b = await database.Users.AsNoTracking().SingleAsync(u => u.Email == otherEmail);
        if (b.PasswordHash is not null && users.PasswordHasher.VerifyHashedPassword(b, b.PasswordHash, password) != PasswordVerificationResult.Failed)
            throw new InvalidOperationException("Test A and Test B must use different passwords.");
        var beforeB = await OtherIdentityAsync();
        await DatabaseTenantContext.UseNewIdentityAsync(database, user.Id, default);
        var before = await SavedDataAsync();
        if (!await users.CheckPasswordAsync(user, password))
        {
            var token = await users.GeneratePasswordResetTokenAsync(user);
            var result = await users.ResetPasswordAsync(user, token, password);
            if (!result.Succeeded)
                throw new InvalidOperationException("The synthetic password failed validation; no changes were committed.");
        }
        if (user.LockoutEnd is not null && !(await users.SetLockoutEndDateAsync(user, null)).Succeeded)
            throw new InvalidOperationException($"Test {label} recovery failed; no changes were committed.");
        if (user.AccessFailedCount > 0 && !(await users.ResetAccessFailedCountAsync(user)).Succeeded)
            throw new InvalidOperationException($"Test {label} recovery failed; no changes were committed.");
        if (before != await SavedDataAsync() || beforeB != await OtherIdentityAsync())
            throw new InvalidOperationException("Preservation check failed; password synchronization rolled back.");
        await transaction.CommitAsync();

        // Snapshot of the other account, used to prove it did not change.
        async Task<string> OtherIdentityAsync() => System.Text.Json.JsonSerializer.Serialize(await database.Users.AsNoTracking()
            .Where(u => u.Email == otherEmail).Select(u => new { u.Id, u.PasswordHash, u.SecurityStamp, u.ConcurrencyStamp, u.AccessFailedCount, u.LockoutEnd }).SingleAsync());

        // Snapshot of the account's saved data, used to prove it did not change.
        async Task<string> SavedDataAsync()
        {
            var profiles = await database.CandidateProfiles.AsNoTracking().Where(p => p.UserId == user.Id).OrderBy(p => p.Id).ToArrayAsync();
            if (profiles.Length != 1) throw new InvalidOperationException($"Test {label} must have its existing profile.");
            var id = profiles[0].Id;
            var resumes = await database.Resumes.AsNoTracking().Where(r => r.CandidateProfileId == id).OrderBy(r => r.Id).ToArrayAsync();
            var resumeIds = resumes.Select(r => r.Id).ToArray();
            return System.Text.Json.JsonSerializer.Serialize(new {
                profiles, resumes,
                extractions = await database.ResumeExtractions.AsNoTracking().Where(r => resumeIds.Contains(r.ResumeId)).OrderBy(r => r.Id).ToArrayAsync(),
                jobs = await database.Jobs.AsNoTracking().Where(r => r.CandidateProfileId == id).OrderBy(r => r.Id).ToArrayAsync(),
                analyses = await database.AnalysisJobs.AsNoTracking().Where(r => r.CandidateProfileId == id).OrderBy(r => r.Id).ToArrayAsync(),
                matches = await database.MatchResults.AsNoTracking().Where(r => r.CandidateProfileId == id).OrderBy(r => r.Id).ToArrayAsync(),
                evidence = await database.EvidenceItems.AsNoTracking().Where(r => r.CandidateProfileId == id).OrderBy(r => r.Id).ToArrayAsync()
            });
        }
    }

    // One-off operator command, never an HTTP endpoint. Does not reset an existing password.
    public static async Task ProvisionAsync(IServiceProvider services, IConfiguration config, IHostEnvironment environment)
    {
        if (environment.EnvironmentName != "Staging" || config["Deployment:EnvironmentName"] != "staging" ||
            !config.GetValue<bool>("Deployment:SyntheticDataOnly") || !config.GetValue<bool>("SyntheticAccounts:PrivacyAcknowledged"))
            throw new InvalidOperationException("Account provisioning requires explicitly acknowledged synthetic staging.");
        var accounts=new[] { "A", "B" }.Select(label => (Label:label,
            Email:config[$"SyntheticAccounts:{label}:Email"]??"",Password:config[$"SyntheticAccounts:{label}:Password"]??"")).ToArray();
        if(accounts.Any(a=>!a.Email.EndsWith("@example.test",StringComparison.OrdinalIgnoreCase)||a.Email.Length>256||a.Password.Length<12||a.Password.Length>256) ||
            accounts[0].Email.Equals(accounts[1].Email,StringComparison.OrdinalIgnoreCase))
            throw new InvalidOperationException("Supply two distinct @example.test addresses and strong passwords through one-off secret variables.");
        await using var scope=services.CreateAsyncScope();
        var database=scope.ServiceProvider.GetRequiredService<ProofPathDbContext>();
        var users=scope.ServiceProvider.GetRequiredService<UserManager<ApplicationUser>>();
        var profiles=scope.ServiceProvider.GetRequiredService<CandidateProfileService>();
        await using var transaction=await database.Database.BeginTransactionAsync();
        foreach(var account in accounts)
        {
            var user=await users.FindByEmailAsync(account.Email);
            if(user is null)
            {
                user=new ApplicationUser { UserName=account.Email,Email=account.Email,EmailConfirmed=true,
                    PrivacyVersion=config["Privacy:CurrentVersion"]??"2026-10-30",PrivacyAcceptedAt=DateTime.UtcNow };
                var result=await users.CreateAsync(user,account.Password);
                if(!result.Succeeded) throw new InvalidOperationException("Synthetic credentials failed the password policy; no accounts committed.");
            }
            else if(!await users.CheckPasswordAsync(user,account.Password))
                throw new InvalidOperationException("An existing synthetic account has different credentials. No password was changed.");
            await DatabaseTenantContext.UseNewIdentityAsync(database,user.Id,default);
            if(!await database.CandidateProfiles.AnyAsync(p=>p.UserId==user.Id))
                await profiles.SaveAsync(user.Id,new ProfileInput("Synthetic "+account.Label,null,"CSE test account",null,null,null),default);
        }
        await transaction.CommitAsync();
    }
}
