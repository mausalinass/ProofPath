using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.FileProviders;
using Microsoft.Extensions.Hosting;
using ProofPath.Api.Production;

namespace ProofPath.Api.Tests;

public sealed class PortableConfigurationTests
{
    private sealed class EnvironmentStub : IHostEnvironment
    {
        public string EnvironmentName { get; set; } = "Staging";
        public string ApplicationName { get; set; } = "Synthetic";
        public string ContentRootPath { get; set; } = "/app";
        public IFileProvider ContentRootFileProvider { get; set; } = new NullFileProvider();
    }
    private static Dictionary<string,string?> Settings() => new()
    {
        ["Deployment:Platform"]="Railway",["Deployment:EnvironmentName"]="staging",["Deployment:SyntheticDataOnly"]="true",
        ["Frontend:Origins:0"]="https://synthetic.vercel.app",["Storage:Provider"]="Supabase",
        ["Frontend:PublicUrl"]="https://synthetic.vercel.app",
        ["Storage:Bucket"]="progress-staging-resumes",["Storage:SupabaseUrl"]="https://synthetic.supabase.co",
        ["Storage:SupabaseServiceKey"]="synthetic-key",["FileSecurity:Provider"]="ClamAV",["Storage:FileSecurityReviewed"]="true",
        ["OpenAI:PrivacyReviewed"]="true",["OpenAI:ApiKey"]="synthetic-key",["GitHub:AppId"]="synthetic",
        ["GitHub:AppSlug"]="synthetic",["GitHub:PrivateKeyPem"]="synthetic"
    };
    [Fact]
    public void AllowsReviewedPrivatePortableStaging() => ProductionConfiguration.Validate(
        new ConfigurationBuilder().AddInMemoryCollection(Settings()).Build(),new EnvironmentStub());

    [Fact]
    public void AllowsCodespacesStagingWithoutChangingAwsProfile()
    {
        var settings = Settings(); settings["Deployment:Platform"] = "Codespaces";
        ProductionConfiguration.Validate(new ConfigurationBuilder().AddInMemoryCollection(settings).Build(), new EnvironmentStub());
    }

    [Theory]
    [InlineData("Auth:RegistrationEnabled", "true")]
    [InlineData("Deployment:SyntheticDataOnly", "false")]
    [InlineData("Deployment:EnvironmentName", "production")]
    [InlineData("OpenAI:RealDataProcessingApproved", "true")]
    [InlineData("Frontend:Origins:0", "http://synthetic.app.github.dev")]
    public void CodespacesCannotBypassPortableSecurity(string key, string value)
    {
        var settings = Settings(); settings["Deployment:Platform"] = "Codespaces"; settings[key] = value;
        Assert.Throws<InvalidOperationException>(() => ProductionConfiguration.Validate(
            new ConfigurationBuilder().AddInMemoryCollection(settings).Build(), new EnvironmentStub()));
    }

    [Theory]
    [InlineData("Deployment:EnvironmentName","production")]
    [InlineData("Deployment:SyntheticDataOnly","false")]
    [InlineData("Auth:RegistrationEnabled","true")]
    [InlineData("OpenAI:RealDataProcessingApproved","true")]
    [InlineData("FileSecurity:Provider","Development")]
    [InlineData("Frontend:PublicUrl","https://different.example")]
    [InlineData("Frontend:Origins:0","http://synthetic.vercel.app")]
    public void RefusesUnsafeOrProductionPortableProfile(string key,string value)
    {
        var settings=Settings();settings[key]=value;
        Assert.Throws<InvalidOperationException>(()=>ProductionConfiguration.Validate(
            new ConfigurationBuilder().AddInMemoryCollection(settings).Build(),new EnvironmentStub()));
    }
}
