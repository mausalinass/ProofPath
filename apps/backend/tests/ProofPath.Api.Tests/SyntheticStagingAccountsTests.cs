using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.FileProviders;
using Microsoft.Extensions.Hosting;
using ProofPath.Api.Production;
using ProofPath.Infrastructure.Identity;
using ProofPath.Infrastructure.Persistence;
using ProofPath.Domain.Entities;

namespace ProofPath.Api.Tests;

[Collection("PostgreSQL API")]
public sealed class SyntheticStagingAccountsTests(ApiFixture fixture)
{
    [Theory]
    [InlineData("Production", "Codespaces", "staging", "true", "true")]
    [InlineData("Staging", "AWS", "staging", "true", "true")]
    [InlineData("Staging", "Codespaces", "production", "true", "true")]
    [InlineData("Staging", "Codespaces", "staging", "false", "true")]
    [InlineData("Staging", "Codespaces", "staging", "true", "false")]
    public async Task PasswordSyncRefusesUnsafeContextsBeforeAccessingAnyUser(string environment, string platform,
        string deployment, string synthetic, string confirmed)
    {
        var configuration = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?> {
            ["Deployment:Platform"] = platform, ["Deployment:EnvironmentName"] = deployment,
            ["Deployment:SyntheticDataOnly"] = synthetic, ["SyntheticAccounts:SyncTestAPasswordConfirmed"] = confirmed,
            ["SyntheticAccounts:SyncTestBPasswordConfirmed"] = confirmed
        }).Build();
        await Assert.ThrowsAsync<InvalidOperationException>(() => SyntheticStagingAccounts.SyncTestAPasswordAsync(
            null!, configuration, new EnvironmentStub { EnvironmentName = environment }));
        await Assert.ThrowsAsync<InvalidOperationException>(() => SyntheticStagingAccounts.SyncTestBPasswordAsync(
            null!, configuration, new EnvironmentStub { EnvironmentName = environment }));
    }

    [Fact]
    public async Task ExplicitTestASyncPreservesProfileResumeAndBAndRollsBackInvalidPassword()
    {
        const string oldPassword = "Old-Synthetic.A-Password-92!";
        const string newPassword = "New-Synthetic.A-Password-73!";
        const string bPassword = "Other-Synthetic.B-Password-84!";
        var values = new Dictionary<string, string?> {
            ["Deployment:Platform"] = "Codespaces", ["Deployment:EnvironmentName"] = "staging",
            ["Deployment:SyntheticDataOnly"] = "true", ["SyntheticAccounts:PrivacyAcknowledged"] = "true",
            ["SyntheticAccounts:SyncTestAPasswordConfirmed"] = "true",
            ["SyntheticAccounts:A:Email"] = SyntheticStagingAccounts.TestAEmail,
            ["SyntheticAccounts:B:Email"] = "progress-test-b@example.test",
            ["SyntheticAccounts:A:Password"] = oldPassword, ["SyntheticAccounts:B:Password"] = bPassword
        };
        IConfiguration Config() => new ConfigurationBuilder().AddInMemoryCollection(values).Build();
        await SyntheticStagingAccounts.ProvisionAsync(fixture.Factory.Services, Config(), new EnvironmentStub());
        await using var scope = fixture.Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<ProofPathDbContext>();
        var users = scope.ServiceProvider.GetRequiredService<UserManager<ApplicationUser>>();
        var a = await db.Users.AsNoTracking().SingleAsync(u => u.Email == SyntheticStagingAccounts.TestAEmail);
        var b = await db.Users.AsNoTracking().SingleAsync(u => u.Email == "progress-test-b@example.test");
        var profile = await db.CandidateProfiles.AsNoTracking().SingleAsync(p => p.UserId == a.Id);
        var resumeId = Guid.NewGuid();
        db.Resumes.Add(new Resume { Id = resumeId, CandidateProfileId = profile.Id, Version = 1,
            FileName = "synthetic-existing.pdf", ContentType = "application/pdf", StorageKey = "synthetic/existing.pdf",
            Sha256 = new string('a', 64), Length = 512, CreatedAt = DateTime.UtcNow });
        await db.SaveChangesAsync();
        var locked = await users.FindByEmailAsync(SyntheticStagingAccounts.TestAEmail);
        locked!.AccessFailedCount = 5;
        locked.LockoutEnd = DateTimeOffset.UtcNow.AddMinutes(15);
        await users.UpdateAsync(locked);
        values["SyntheticAccounts:A:Password"] = newPassword;
        await SyntheticStagingAccounts.SyncTestAPasswordAsync(fixture.Factory.Services, Config(), new EnvironmentStub());
        var changed = await db.Users.AsNoTracking().SingleAsync(u => u.Id == a.Id);
        Assert.Equal(PasswordVerificationResult.Failed, users.PasswordHasher.VerifyHashedPassword(changed, changed.PasswordHash!, oldPassword));
        Assert.NotEqual(PasswordVerificationResult.Failed, users.PasswordHasher.VerifyHashedPassword(changed, changed.PasswordHash!, newPassword));
        Assert.NotEqual(a.SecurityStamp, changed.SecurityStamp);
        Assert.Equal(0, changed.AccessFailedCount);
        Assert.Null(changed.LockoutEnd);
        Assert.Equal(profile.Id, (await db.CandidateProfiles.AsNoTracking().SingleAsync(p => p.UserId == a.Id)).Id);
        Assert.Equal("synthetic/existing.pdf", (await db.Resumes.AsNoTracking().SingleAsync(r => r.Id == resumeId)).StorageKey);
        var unchangedB = await db.Users.AsNoTracking().SingleAsync(u => u.Id == b.Id);
        Assert.Equal(b.PasswordHash, unchangedB.PasswordHash);
        Assert.Equal(b.SecurityStamp, unchangedB.SecurityStamp);
        Assert.Equal(b.ConcurrencyStamp, unchangedB.ConcurrencyStamp);
        await SyntheticStagingAccounts.SyncTestAPasswordAsync(fixture.Factory.Services, Config(), new EnvironmentStub());
        Assert.Equal(changed.SecurityStamp, (await db.Users.AsNoTracking().SingleAsync(u => u.Id == a.Id)).SecurityStamp);
        values["SyntheticAccounts:A:Password"] = "ALL-UPPERCASE-1234567890!";
        await Assert.ThrowsAsync<InvalidOperationException>(() => SyntheticStagingAccounts.SyncTestAPasswordAsync(fixture.Factory.Services, Config(), new EnvironmentStub()));
        Assert.Equal(changed.PasswordHash, (await db.Users.AsNoTracking().SingleAsync(u => u.Id == a.Id)).PasswordHash);
        Assert.True(await db.Resumes.AnyAsync(r => r.Id == resumeId));

        values["SyntheticAccounts:SyncTestBPasswordConfirmed"] = "true";
        values["SyntheticAccounts:B:Password"] = "New-Synthetic.B-Password-81!";
        var bProfile = await db.CandidateProfiles.AsNoTracking().SingleAsync(p => p.UserId == b.Id);
        var bResumeId = Guid.NewGuid();
        db.Resumes.Add(new Resume { Id = bResumeId, CandidateProfileId = bProfile.Id, Version = 1,
            FileName = "synthetic-b-existing.pdf", ContentType = "application/pdf", StorageKey = "synthetic/b-existing.pdf",
            Sha256 = new string('b', 64), Length = 512, CreatedAt = DateTime.UtcNow });
        await db.SaveChangesAsync();
        await SyntheticStagingAccounts.SyncTestBPasswordAsync(fixture.Factory.Services, Config(), new EnvironmentStub());
        var changedB = await db.Users.AsNoTracking().SingleAsync(u => u.Id == b.Id);
        Assert.NotEqual(PasswordVerificationResult.Failed, users.PasswordHasher.VerifyHashedPassword(changedB, changedB.PasswordHash!, values["SyntheticAccounts:B:Password"]!));
        Assert.Equal(PasswordVerificationResult.Failed, users.PasswordHasher.VerifyHashedPassword(changedB, changedB.PasswordHash!, bPassword));
        Assert.NotEqual(b.SecurityStamp, changedB.SecurityStamp);
        Assert.Equal(bProfile.Id, (await db.CandidateProfiles.AsNoTracking().SingleAsync(p => p.UserId == b.Id)).Id);
        Assert.Equal("synthetic/b-existing.pdf", (await db.Resumes.AsNoTracking().SingleAsync(r => r.Id == bResumeId)).StorageKey);
        var unchangedA = await db.Users.AsNoTracking().SingleAsync(u => u.Id == a.Id);
        Assert.Equal(changed.PasswordHash, unchangedA.PasswordHash);
        Assert.Equal(changed.SecurityStamp, unchangedA.SecurityStamp);
        Assert.Equal(changed.ConcurrencyStamp, unchangedA.ConcurrencyStamp);
        await SyntheticStagingAccounts.SyncTestBPasswordAsync(fixture.Factory.Services, Config(), new EnvironmentStub());
        Assert.Equal(changedB.SecurityStamp, (await db.Users.AsNoTracking().SingleAsync(u => u.Id == b.Id)).SecurityStamp);
        foreach (var invalid in new[] { newPassword, "ALL-UPPERCASE-1234567890!", "Invalid\nMultiline-password-81!" })
        {
            values["SyntheticAccounts:B:Password"] = invalid;
            await Assert.ThrowsAsync<InvalidOperationException>(() => SyntheticStagingAccounts.SyncTestBPasswordAsync(fixture.Factory.Services, Config(), new EnvironmentStub()));
            Assert.Equal(changedB.PasswordHash, (await db.Users.AsNoTracking().SingleAsync(u => u.Id == b.Id)).PasswordHash);
        }
    }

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
