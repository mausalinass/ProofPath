using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.FileProviders;
using Microsoft.Extensions.Hosting;
using ProofPath.Api.Production;

namespace ProofPath.Api.Tests;

public sealed class ProductionConfigurationTests
{
    private sealed class EnvironmentStub(string name) : IHostEnvironment
    {
        public string EnvironmentName { get; set; } = name;
        public string ApplicationName { get; set; } = "Synthetic";
        public string ContentRootPath { get; set; } = "/app";
        public IFileProvider ContentRootFileProvider { get; set; } = new NullFileProvider();
    }
    private static Dictionary<string, string?> Settings() => new()
    {
        ["Deployment:EnvironmentName"] = "production",
        ["Frontend:Origins:0"] = "https://synthetic.example",
        ["Frontend:PublicUrl"] = "https://synthetic.example",
        ["Storage:Provider"] = "S3",
        ["Storage:Region"] = "us-east-2",
        ["Storage:Bucket"] = "synthetic",
        ["Storage:FileSecurityReviewed"] = "true",
        ["FileSecurity:Provider"] = "ClamAV",
        ["OpenAI:PrivacyReviewed"] = "true",
        ["OpenAI:RealDataProcessingApproved"] = "true",
        ["OpenAI:ApiKey"] = "synthetic",
        ["DataProtection:RequireEncryptedKeyRing"] = "true",
        ["DataProtection:CertificatePath"] = "/synthetic",
        ["Auth:RequireConfirmedEmail"] = "true",
        ["Auth:RequirePrivacyConsent"] = "true",
        ["Email:Enabled"] = "true",
        ["Email:SenderAddress"] = "sender@example.test",
        ["Privacy:CurrentVersion"] = "2026-10-30",
        ["GitHub:AppId"] = "synthetic",
        ["GitHub:AppSlug"] = "synthetic",
        ["GitHub:PrivateKeyPem"] = "synthetic",
        ["GitHub:ClientId"] = "synthetic",
        ["GitHub:ClientSecret"] = "synthetic"
    };
    private static void Validate(Dictionary<string, string?> settings, string environment = "Production") =>
        ProductionConfiguration.Validate(new ConfigurationBuilder().AddInMemoryCollection(settings).Build(), new EnvironmentStub(environment));

    [Fact]
    public void CompleteProductionConfigurationIsAccepted() => Validate(Settings());

    [Theory]
    [InlineData("Development")]
    [InlineData("Testing")]
    public void LocalEnvironmentsNeedNoHostedConfiguration(string environment) => Validate([], environment);

    [Theory]
    [InlineData("Security:AbuseProtectionEnabled", "false")]
    [InlineData("Frontend:Origins:0", "*")]
    [InlineData("Frontend:PublicUrl", null)]
    [InlineData("Storage:Provider", "Local")]
    [InlineData("Storage:Region", null)]
    [InlineData("Storage:Bucket", "REPLACE")]
    [InlineData("Storage:FileSecurityReviewed", "false")]
    [InlineData("FileSecurity:Provider", "Development")]
    [InlineData("OpenAI:PrivacyReviewed", "false")]
    [InlineData("OpenAI:RealDataProcessingApproved", "false")]
    [InlineData("OpenAI:ApiKey", "REPLACE")]
    [InlineData("DataProtection:RequireEncryptedKeyRing", "false")]
    [InlineData("DataProtection:CertificatePath", null)]
    [InlineData("Auth:RequireConfirmedEmail", "false")]
    [InlineData("Auth:RequirePrivacyConsent", "false")]
    [InlineData("Email:Enabled", "false")]
    [InlineData("Email:SenderAddress", null)]
    [InlineData("Privacy:CurrentVersion", null)]
    [InlineData("GitHub:ClientId", null)]
    [InlineData("GitHub:ClientSecret", "REPLACE")]
    [InlineData("GitHub:PrivateKeyPem", null)]
    public void EachProductionSafeguardIsMandatory(string key, string? value)
    {
        var settings = Settings();
        if (value is null) settings.Remove(key); else settings[key] = value;
        Assert.Throws<InvalidOperationException>(() => Validate(settings));
    }
}
