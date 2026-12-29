using Microsoft.Extensions.Configuration;

namespace ProofPath.Infrastructure;

public static class PortableHostingProfile
{
    /// <summary>Tells whether the app runs on a portable (non-AWS) host behind its own HTTPS gateway.</summary>
    public static bool IsEnabled(IConfiguration configuration) =>
        IsContainerHost(configuration) ||
        string.Equals(configuration["Deployment:Platform"], "Railway", StringComparison.OrdinalIgnoreCase) ||
        string.Equals(configuration["Deployment:Platform"], "Codespaces", StringComparison.OrdinalIgnoreCase);

    // The only portable platform reviewed for production; Railway and Codespaces stay limited to staging.
    private static bool IsContainerHost(IConfiguration configuration) =>
        string.Equals(configuration["Deployment:Platform"], "Container", StringComparison.OrdinalIgnoreCase);

    /// <summary>Throws unless a portable host is explicit container production or closed, synthetic-data staging, with a single HTTPS origin.</summary>
    public static void Validate(IConfiguration configuration, string environmentName)
    {
        if (!IsEnabled(configuration)) return;
        var production = IsContainerHost(configuration) && environmentName == "Production";
        if (production && (configuration["Deployment:EnvironmentName"] != "production" || configuration.GetValue<bool>("Deployment:SyntheticDataOnly")))
            throw new InvalidOperationException("Container production requires Deployment:EnvironmentName=production and real-data mode.");
        if (!production && (environmentName != "Staging" || configuration["Deployment:EnvironmentName"] != "staging" ||
            !configuration.GetValue<bool>("Deployment:SyntheticDataOnly") || configuration.GetValue<bool>("Auth:RegistrationEnabled") ||
            configuration.GetValue<bool>("OpenAI:RealDataProcessingApproved")))
            throw new InvalidOperationException("The portable profile permits only closed-registration, synthetic-data Staging.");
        var origins = configuration.GetSection("Frontend:Origins").Get<string[]>() ?? [];
        if (origins.Length != 1 || !Uri.TryCreate(origins[0], UriKind.Absolute, out var uri) || uri.Scheme != "https" ||
            uri.AbsolutePath != "/" || uri.UserInfo.Length != 0 || uri.Query.Length != 0 || uri.Fragment.Length != 0 ||
            configuration["Frontend:PublicUrl"]?.TrimEnd('/') != origins[0].TrimEnd('/'))
            throw new InvalidOperationException("Use the same explicit HTTPS frontend origin for cookies and callbacks.");
    }
}
