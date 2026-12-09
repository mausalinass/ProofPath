using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using ProofPath.Application.Candidates;
using ProofPath.Infrastructure.Identity;
using ProofPath.Infrastructure.Persistence;

namespace ProofPath.Api.Production;

public static class SyntheticStagingAccounts
{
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
