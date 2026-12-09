using System.Net.Http.Json;
using Microsoft.Extensions.Configuration;

namespace ProofPath.Infrastructure.Identity;

// Optional portable sender. Credentials and recipients never go to the frontend or logs.
public sealed class ResendAccountEmailSender(HttpClient client, IConfiguration configuration) : IAccountEmailSender
{
    public Task SendVerificationAsync(string email, string link, CancellationToken ct) => SendAsync(email, "Verify your email", link, ct);
    public Task SendPasswordResetAsync(string email, string link, CancellationToken ct) => SendAsync(email, "Reset your password", link, ct);

    private async Task SendAsync(string email, string action, string link, CancellationToken ct)
    {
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
