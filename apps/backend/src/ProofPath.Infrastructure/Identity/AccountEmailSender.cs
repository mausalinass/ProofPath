using Amazon.SimpleEmailV2;
using Amazon.SimpleEmailV2.Model;
using Microsoft.Extensions.Configuration;

namespace ProofPath.Infrastructure.Identity;

public interface IAccountEmailSender
{
    Task SendVerificationAsync(string email, string link, CancellationToken cancellationToken);
    Task SendPasswordResetAsync(string email, string link, CancellationToken cancellationToken);
}

public sealed class SesAccountEmailSender(IAmazonSimpleEmailServiceV2 ses, IConfiguration configuration) : IAccountEmailSender
{
    /// <inheritdoc />
    public Task SendVerificationAsync(string email, string link, CancellationToken cancellationToken) =>
        SendAsync(email, AccountEmailContent.Verification(link), cancellationToken);

    /// <inheritdoc />
    public Task SendPasswordResetAsync(string email, string link, CancellationToken cancellationToken) =>
        SendAsync(email, AccountEmailContent.PasswordReset(link), cancellationToken);

    /// <summary>Sends an account email through Amazon SES.</summary>
    private async Task SendAsync(string email, AccountEmailContent content, CancellationToken cancellationToken)
    {
        var sender = configuration["Email:SenderAddress"] ?? throw new InvalidOperationException("Email:SenderAddress is not configured.");
        await ses.SendEmailAsync(new SendEmailRequest
        {
            FromEmailAddress = sender,
            Destination = new Destination { ToAddresses = [email] },
            Content = new EmailContent
            {
                Simple = new Message
                {
                    Subject = new Content { Data = content.Subject, Charset = "UTF-8" },
                    Body = new Body
                    {
                        Text = new Content { Data = content.Text, Charset = "UTF-8" },
                        Html = new Content { Data = content.Html, Charset = "UTF-8" }
                    }
                }
            }
        }, cancellationToken);
    }
}

public sealed class DisabledAccountEmailSender : IAccountEmailSender
{
    /// <inheritdoc />
    public Task SendVerificationAsync(string email, string link, CancellationToken cancellationToken) => Task.CompletedTask;
    /// <inheritdoc />
    public Task SendPasswordResetAsync(string email, string link, CancellationToken cancellationToken) => Task.CompletedTask;
}
