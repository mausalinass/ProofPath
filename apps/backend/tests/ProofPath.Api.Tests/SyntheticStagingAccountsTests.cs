using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.FileProviders;
using Microsoft.Extensions.Hosting;
using ProofPath.Api.Production;
using ProofPath.Infrastructure.Identity;
using ProofPath.Infrastructure.Persistence;

namespace ProofPath.Api.Tests;

[Collection("PostgreSQL API")]
public sealed class SyntheticStagingAccountsTests(ApiFixture fixture)
{
    private sealed class EnvironmentStub : IHostEnvironment
    {
        public string EnvironmentName { get; set; }="Staging";
        public string ApplicationName { get; set; }="Synthetic";
        public string ContentRootPath { get; set; }="/app";
        public IFileProvider ContentRootFileProvider { get; set; }=new NullFileProvider();
    }
    [Fact]
    public async Task SeedIsIdempotentDoesNotResetPasswordsAndRefusesProduction()
    {
        var suffix=Guid.NewGuid().ToString("N");
        var data=new Dictionary<string,string?> {
            ["Deployment:EnvironmentName"]="staging",["Deployment:SyntheticDataOnly"]="true",["SyntheticAccounts:PrivacyAcknowledged"]="true",
            ["SyntheticAccounts:A:Email"]=$"portable-a-{suffix}@example.test",["SyntheticAccounts:B:Email"]=$"portable-b-{suffix}@example.test",
            ["SyntheticAccounts:A:Password"]="Synthetic-only.P4ssword!",["SyntheticAccounts:B:Password"]="Synthetic-only.P4ssword!"
        };
        IConfiguration Config()=>new ConfigurationBuilder().AddInMemoryCollection(data).Build();
        for(var i=0;i<2;i++) await SyntheticStagingAccounts.ProvisionAsync(fixture.Factory.Services,Config(),new EnvironmentStub());
        await using var scope=fixture.Factory.Services.CreateAsyncScope();
        var users=scope.ServiceProvider.GetRequiredService<UserManager<ApplicationUser>>();
        var a=await users.FindByEmailAsync(data["SyntheticAccounts:A:Email"]!);Assert.NotNull(a);
        var b=await users.FindByEmailAsync(data["SyntheticAccounts:B:Email"]!);Assert.NotNull(b);Assert.NotEqual(a.Id,b.Id);
        var db=scope.ServiceProvider.GetRequiredService<ProofPathDbContext>();
        Assert.Equal(2,await db.CandidateProfiles.CountAsync(p=>p.UserId==a.Id||p.UserId==b.Id));
        data["SyntheticAccounts:A:Password"]="Different-only.P4ssword!";
        await Assert.ThrowsAsync<InvalidOperationException>(()=>SyntheticStagingAccounts.ProvisionAsync(fixture.Factory.Services,Config(),new EnvironmentStub()));
        Assert.True(await users.CheckPasswordAsync(a,"Synthetic-only.P4ssword!"));
        await Assert.ThrowsAsync<InvalidOperationException>(()=>SyntheticStagingAccounts.ProvisionAsync(fixture.Factory.Services,Config(),new EnvironmentStub {EnvironmentName="Production"}));
    }
}
