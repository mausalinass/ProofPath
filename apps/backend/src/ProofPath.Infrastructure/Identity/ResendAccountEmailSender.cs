using System.Net.Http.Json;
using System.Net.Mail;
using Microsoft.Extensions.Configuration;

namespace ProofPath.Infrastructure.Identity;

// Optional portable sender. Credentials and recipients never go to the frontend or logs.
public sealed class ResendAccountEmailSender(HttpClient client, IConfiguration configuration) : IAccountEmailSender
{
    /// <inheritdoc />
    public Task SendVerificationAsync(string email, string link, CancellationToken ct) => SendAsync(email, "Verify your email", link, ct);
    /// <inheritdoc />
    public Task SendPasswordResetAsync(string email, string link, CancellationToken ct) => SendAsync(email, "Reset your password", link, ct);

    /// <summary>Sends an email with one link through Resend; synthetic staging mail goes to the owner's inbox.</summary>
    private async Task SendAsync(string email, string action, string link, CancellationToken ct)
    {
        var testRecipient = configuration["Email:StagingRecipient"];
        if (!string.IsNullOrWhiteSpace(testRecipient))
        {
            // Reserved test addresses cannot receive email. Route only synthetic test
            // mail to the privately configured owner inbox; never reroute real users.
            if (!string.Equals(configuration["Deployment:Platform"], "Codespaces", StringComparison.Ordinal) ||
                !string.Equals(configuration["Deployment:EnvironmentName"], "staging", StringComparison.Ordinal) ||
                !configuration.GetValue<bool>("Deployment:SyntheticDataOnly") ||
                !email.EndsWith("@example.test", StringComparison.OrdinalIgnoreCase) ||
                testRecipient.Length > 254 || testRecipient.Contains('\r') || testRecipient.Contains('\n') ||
                !MailAddress.TryCreate(testRecipient, out var address) || address.Address != testRecipient)
                throw new InvalidOperationException("Synthetic email routing is restricted to the reviewed staging profile.");
            email = testRecipient;
        }
        var key = configuration["Email:ApiKey"] ?? throw new InvalidOperationException("Configure the email API credential.");
        var sender = configuration["Email:SenderAddress"] ?? throw new InvalidOperationException("Configure a verified email sender.");
        using var request = new HttpRequestMessage(HttpMethod.Post, "https://api.resend.com/emails");
        request.Headers.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", key);
        request.Content = JsonContent.Create(new { from = sender, to = new[] { email }, subject = $"{ProductBrand.Name}: {action}",
            text = $"{action}: {link}\n\nIf you did not request this action, ignore this message." });
        using var response = await client.SendAsync(request, ct);
        if (!response.IsSuccessStatusCode) throw new IOException("Account email could not be sent.");
    }
}
