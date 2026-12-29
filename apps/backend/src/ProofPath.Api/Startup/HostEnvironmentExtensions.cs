namespace ProofPath.Api.Startup;

internal static class HostEnvironmentExtensions
{
    /// <summary>Tells whether the app runs on a developer machine or under automated tests.</summary>
    public static bool IsLocal(this IHostEnvironment environment) =>
        environment.IsDevelopment() || environment.IsEnvironment("Testing");
}
