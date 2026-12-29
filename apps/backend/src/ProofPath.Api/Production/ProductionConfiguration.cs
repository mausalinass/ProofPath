namespace ProofPath.Api.Production;

public static class ProductionConfiguration
{
    /// <summary>Stops a hosted deployment from starting with unsafe or incomplete configuration.</summary>
    public static void Validate(IConfiguration configuration, IHostEnvironment environment)
    {
        ProofPath.Infrastructure.PortableHostingProfile.Validate(configuration, environment.EnvironmentName);
        if (environment.IsDevelopment() || environment.IsEnvironment("Testing")) return;
        Require(configuration.GetValue<bool?>("Security:AbuseProtectionEnabled") != false,
            "Hosted deployments require abuse admission control.");

        var origins = configuration.GetSection("Frontend:Origins").Get<string[]>() ?? [];
        Require(origins.Length > 0 && origins.All(origin => Uri.TryCreate(origin, UriKind.Absolute, out _) && origin != "*"),
            "Configure explicit Frontend:Origins for production.");
        var supabase = string.Equals(configuration["Storage:Provider"], "Supabase", StringComparison.OrdinalIgnoreCase);
        Require(supabase || string.Equals(configuration["Storage:Provider"], "S3", StringComparison.OrdinalIgnoreCase),
            "Hosted deployments require reviewed private S3 or Supabase storage.");
        if (configuration.GetValue<bool>("Email:Enabled") && string.Equals(configuration["Email:Provider"], "Resend", StringComparison.OrdinalIgnoreCase))
        {
            Require(!string.IsNullOrWhiteSpace(configuration["Email:ApiKey"]) && configuration["Email:ApiKey"] != "REPLACE" &&
                !string.IsNullOrWhiteSpace(configuration["Email:SenderAddress"]) && configuration["Email:SenderAddress"] != "REPLACE",
                "Configure the verified portable email sender and its server credential.");
        }
        Require(string.Equals(configuration["FileSecurity:Provider"], "ClamAV", StringComparison.OrdinalIgnoreCase),
            "Production requires FileSecurity:Provider=ClamAV.");
        Require(configuration.GetValue<bool>("Storage:FileSecurityReviewed"),
            "Production requires Storage:FileSecurityReviewed=true.");
        Require(configuration.GetValue<bool>("OpenAI:PrivacyReviewed"),
            "Production requires OpenAI:PrivacyReviewed=true.");
        if (string.Equals(configuration["Deployment:EnvironmentName"], "production", StringComparison.OrdinalIgnoreCase))
        {
            Require(configuration.GetValue<bool>("DataProtection:RequireEncryptedKeyRing") &&
                !string.IsNullOrWhiteSpace(configuration["DataProtection:CertificatePath"]),
                "Production requires an explicitly encrypted key ring.");
            Require(configuration.GetValue<bool>("OpenAI:RealDataProcessingApproved"),
                "Production real-data processing requires explicit owner approval or an approved provider retention control.");
            Require(!configuration.GetValue<bool>("Auth:RegistrationEnabled") || configuration.GetValue<bool>("Auth:PublicRegistrationApproved"),
                "Public registration requires the owner's recorded approval: Auth:PublicRegistrationApproved=true.");
            Require(configuration.GetValue<bool>("Auth:RequireConfirmedEmail"),
                "Production requires Auth:RequireConfirmedEmail=true.");
            Require(configuration.GetValue<bool>("Auth:RequirePrivacyConsent"),
                "Production requires Auth:RequirePrivacyConsent=true.");
            Require(configuration.GetValue<bool>("Email:Enabled") && !string.IsNullOrWhiteSpace(configuration["Email:SenderAddress"]),
                "Production requires a verified account-email sender.");
            Require(!string.IsNullOrWhiteSpace(configuration["Privacy:CurrentVersion"]),
                "Configure Privacy:CurrentVersion for production.");
            Require(Uri.TryCreate(configuration["Frontend:PublicUrl"], UriKind.Absolute, out _),
                "Configure Frontend:PublicUrl for production.");
            foreach (var key in new[] { "GitHub:ClientId", "GitHub:ClientSecret" })
                Require(!string.IsNullOrWhiteSpace(configuration[key]) && configuration[key] != "REPLACE",
                    $"Configure {key} securely for production.");
        }
        var storageKeys = supabase ? new[] { "Storage:SupabaseUrl", "Storage:SupabaseServiceKey" } : new[] { "Storage:Region" };
        foreach (var key in storageKeys.Concat(new[] { "Storage:Bucket", "OpenAI:ApiKey", "GitHub:AppId", "GitHub:AppSlug", "GitHub:PrivateKeyPem" }))
            Require(!string.IsNullOrWhiteSpace(configuration[key]) && !string.Equals(configuration[key], "REPLACE", StringComparison.Ordinal), $"Configure {key} securely for production.");
    }

    /// <summary>Throws with the given message when the condition is not met.</summary>
    private static void Require(bool condition, string message)
    {
        if (!condition) throw new InvalidOperationException(message);
    }
}
