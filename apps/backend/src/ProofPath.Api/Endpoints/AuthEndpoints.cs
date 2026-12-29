using ProofPath.Application.Candidates;
using ProofPath.Infrastructure.Persistence;
using System.Security.Claims;
using Microsoft.AspNetCore.Identity;
using ProofPath.Infrastructure.Identity;
using Microsoft.AspNetCore.WebUtilities;
using System.Text;
using ProofPath.Api.Production;

namespace ProofPath.Api.Endpoints;

public static class AuthEndpoints
{
    /// <summary>Maps the account routes: registration, sessions, email verification and password recovery.</summary>
    public static IEndpointRouteBuilder MapAuthEndpoints(this IEndpointRouteBuilder endpoints, string prefix = "/api/auth")
    {
        endpoints.MapPost($"{prefix}/register", async (
            RegisterRequest request,
            UserManager<ApplicationUser> userManager,
            ProofPathDbContext database,
            CandidateProfileService profiles,
            IAccountEmailSender emails,
            IConfiguration configuration,
            IHostEnvironment environment,
            ILoggerFactory loggerFactory,
            CancellationToken cancellationToken) =>
        {
            var registrationEnabled = configuration.GetValue<bool?>("Auth:RegistrationEnabled")
                ?? environment.IsDevelopment() || environment.IsEnvironment("Testing");
            if (!registrationEnabled)
                return EndpointSupport.CodedProblem("REGISTRATION_DISABLED", "Public registration is not enabled for this environment.", 403);
            if (string.IsNullOrWhiteSpace(request.Email))
            {
                return Results.ValidationProblem(new Dictionary<string, string[]>
                {
                    ["email"] = ["Email is required."]
                });
            }

            if (string.IsNullOrWhiteSpace(request.Password))
            {
                return Results.ValidationProblem(new Dictionary<string, string[]>
                {
                    ["password"] = ["Password is required."]
                });
            }

            if (string.IsNullOrWhiteSpace(request.FirstName))
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["firstName"] = ["Name is required."] });

            if (request.Email.Length > 256 || request.Password.Length > 256)
                return Results.Problem("Email or password exceeds the allowed length.", statusCode: 400);

            var profile = new ProfileInput(request.FirstName, request.LastName, null, null, null, null);
            var profileErrors = profile.Validate();
            if (profileErrors.Count != 0) return Results.ValidationProblem(profileErrors);

            var privacyVersion = configuration["Privacy:CurrentVersion"] ?? "2026-10-30";
            var privacyRequired = configuration.GetValue<bool?>("Auth:RequirePrivacyConsent")
                ?? !(environment.IsDevelopment() || environment.IsEnvironment("Testing"));
            if (privacyRequired && (!request.AcceptPrivacy || !string.Equals(request.PrivacyVersion, privacyVersion, StringComparison.Ordinal)))
                return Results.ValidationProblem(new Dictionary<string, string[]> { ["privacy"] = ["Accept the current privacy notice to create an account."] });

            await using var transaction = await database.Database.BeginTransactionAsync(cancellationToken);
            var user = new ApplicationUser
            {
                Email = request.Email,
                UserName = request.Email,
                PrivacyAcceptedAt = request.AcceptPrivacy ? DateTime.UtcNow : null,
                PrivacyVersion = request.AcceptPrivacy ? privacyVersion : null
            };

            var result = await userManager.CreateAsync(user, request.Password);

            if (!result.Succeeded)
            {
                var errors = result.Errors
                    .GroupBy(e => e.Code)
                    .ToDictionary(g => g.Key, g => g.Select(e => e.Description).ToArray());

                return Results.ValidationProblem(errors);
            }

            await DatabaseTenantContext.UseNewIdentityAsync(database, user.Id, cancellationToken);
            await profiles.SaveAsync(user.Id, profile, cancellationToken);
            await transaction.CommitAsync(cancellationToken);
            var confirmationRequired = userManager.Options.SignIn.RequireConfirmedEmail;
            // The account already exists here: a delivery failure must not fail the request, the user can ask for another email.
            if (confirmationRequired) await TrySendVerificationAsync(user, userManager, emails, configuration, loggerFactory, cancellationToken);
            return Results.Created($"{prefix}/register/{user.Id}", new
            {
                user.Id,
                user.Email,
                requiresEmailConfirmation = confirmationRequired
            });
        }).RequireRateLimiting("auth");

        endpoints.MapPost($"{prefix}/login", async (
            LoginRequest request,
            UserManager<ApplicationUser> userManager,
            SignInManager<ApplicationUser> signInManager) =>
        {
            if (string.IsNullOrWhiteSpace(request.Email))
            {
                return Results.ValidationProblem(new Dictionary<string, string[]>
                {
                    ["email"] = ["Email is required."]
                });
            }

            if (string.IsNullOrWhiteSpace(request.Password))
            {
                return Results.ValidationProblem(new Dictionary<string, string[]>
                {
                    ["password"] = ["Password is required."]
                });
            }

            if (request.Email.Length > 256 || request.Password.Length > 256)
                return Results.Problem("Invalid credentials.", statusCode: 401);

            var user = await userManager.FindByEmailAsync(request.Email);
            if (user is null)
            {
                return Results.Problem("Invalid credentials.", statusCode: 401);
            }

            var result = await signInManager.PasswordSignInAsync(user, request.Password, isPersistent: false, lockoutOnFailure: true);
            if (result.IsNotAllowed && await userManager.CheckPasswordAsync(user, request.Password))
                return EndpointSupport.CodedProblem("EMAIL_NOT_VERIFIED", "Verify your email before signing in.", 403);
            if (!result.Succeeded)
            {
                return Results.Problem("Invalid credentials.", statusCode: 401);
            }

            return Results.Ok(new { user.Id, user.Email });
        }).RequireRateLimiting("auth");

        endpoints.MapPost($"{prefix}/confirm-email", async (ConfirmEmailRequest request,
            UserManager<ApplicationUser> users, CancellationToken cancellationToken) =>
        {
            var user = IsValidEmailInput(request.Email) ? await users.FindByEmailAsync(request.Email!) : null;
            if (user is null || !TryDecodeToken(request.Token, out var token)) return Results.Problem("The verification link is invalid.", statusCode: 400);
            var result = await users.ConfirmEmailAsync(user, token);
            return result.Succeeded ? Results.NoContent() : Results.Problem("The verification link is invalid or expired.", statusCode: 400);
        }).RequireRateLimiting("auth");

        endpoints.MapPost($"{prefix}/resend-verification", async (ResendVerificationRequest request,
            UserManager<ApplicationUser> users, IAccountEmailSender emails, IConfiguration configuration,
            ILoggerFactory loggerFactory, CancellationToken cancellationToken) =>
        {
            var user = IsValidEmailInput(request.Email) ? await users.FindByEmailAsync(request.Email!) : null;
            if (user is not null && !await users.IsEmailConfirmedAsync(user))
                await TrySendVerificationAsync(user, users, emails, configuration, loggerFactory, cancellationToken);
            return Results.Accepted(value: new { message = "If that account still needs verification, a new link has been sent." });
        }).RequireRateLimiting("auth");

        endpoints.MapPost($"{prefix}/forgot-password", async (ForgotPasswordRequest request,
            UserManager<ApplicationUser> users, IAccountEmailSender emails, IConfiguration configuration,
            ILoggerFactory loggerFactory, CancellationToken cancellationToken) =>
        {
            var user = IsValidEmailInput(request.Email) ? await users.FindByEmailAsync(request.Email!) : null;
            if (user is not null && await users.IsEmailConfirmedAsync(user))
            {
                var link = AccountLink(configuration, "reset-password", user, await users.GeneratePasswordResetTokenAsync(user));
                try
                {
                    await emails.SendPasswordResetAsync(user.Email!, link, cancellationToken);
                }
                catch (Exception) when (!cancellationToken.IsCancellationRequested)
                {
                    // Delivery failures must not identify registered accounts. Do not
                    // log the exception: providers may include recipients or tokens.
                    loggerFactory.CreateLogger("AccountRecovery").LogWarning(
                        new EventId(4101, "RecoveryEmailDeliveryFailed"),
                        "Account recovery email delivery failed.");
                }
            }
            return Results.Accepted(value: new { message = "If that verified account exists, a reset link has been sent." });
        }).RequireRateLimiting("auth");

        endpoints.MapPost($"{prefix}/reset-password", async (ResetPasswordRequest request,
            UserManager<ApplicationUser> users) =>
        {
            var user = IsValidEmailInput(request.Email) ? await users.FindByEmailAsync(request.Email!) : null;
            if (user is null || !TryDecodeToken(request.Token, out var token) || string.IsNullOrWhiteSpace(request.Password) || request.Password.Length > 256)
                return Results.Problem("The password reset link is invalid or expired.", statusCode: 400);
            var result = await users.ResetPasswordAsync(user, token, request.Password);
            if (!result.Succeeded)
            {
                var errors = result.Errors.GroupBy(error => error.Code).ToDictionary(group => group.Key, group => group.Select(error => error.Description).ToArray());
                return Results.ValidationProblem(errors);
            }
            await users.UpdateSecurityStampAsync(user);
            return Results.NoContent();
        }).RequireRateLimiting("auth");

        endpoints.MapPost($"{prefix}/logout", async (
            SignInManager<ApplicationUser> signInManager) =>
        {
            await signInManager.SignOutAsync();
            return Results.NoContent();
        }).RequireAuthorization();

        endpoints.MapGet($"{prefix}/me", (ClaimsPrincipal principal) =>
        {
            var id = principal.FindFirstValue(ClaimTypes.NameIdentifier);
            var email = principal.FindFirstValue(ClaimTypes.Email);

            return Results.Ok(new { id, email });
        })
        .RequireAuthorization();

        return endpoints;
    }

    /// <summary>Emails a verification link; a delivery failure is logged without identifying the account.</summary>
    private static async Task TrySendVerificationAsync(ApplicationUser user, UserManager<ApplicationUser> users, IAccountEmailSender emails,
        IConfiguration configuration, ILoggerFactory loggerFactory, CancellationToken cancellationToken)
    {
        var link = AccountLink(configuration, "verify-email", user, await users.GenerateEmailConfirmationTokenAsync(user));
        try { await emails.SendVerificationAsync(user.Email!, link, cancellationToken); }
        catch (Exception) when (!cancellationToken.IsCancellationRequested)
        {
            // Do not log the exception: providers may include recipients or tokens.
            loggerFactory.CreateLogger("AccountVerification").LogWarning(
                new EventId(4102, "VerificationEmailDeliveryFailed"), "Account verification email delivery failed.");
        }
    }

    /// <summary>Builds the link of an account email; throws when the public address is not configured.</summary>
    private static string AccountLink(IConfiguration configuration, string page, ApplicationUser user, string token)
    {
        var origin = configuration["Frontend:PublicUrl"] ?? configuration.GetSection("Frontend:Origins").Get<string[]>()?.FirstOrDefault()
            ?? throw new InvalidOperationException("Frontend:PublicUrl is not configured.");
        return $"{origin.TrimEnd('/')}/{page}?email={Uri.EscapeDataString(user.Email!)}&token={Uri.EscapeDataString(EncodeToken(token))}";
    }

    /// <summary>Encodes an identity token for use in a link.</summary>
    private static string EncodeToken(string token) => WebEncoders.Base64UrlEncode(Encoding.UTF8.GetBytes(token));
    /// <summary>Tells whether the email is present and within the length limit.</summary>
    private static bool IsValidEmailInput(string? email) => email is { Length: <= 256 } && !string.IsNullOrWhiteSpace(email);
    /// <summary>Decodes a token taken from a link; returns false when it is malformed.</summary>
    private static bool TryDecodeToken(string? value, out string token)
    {
        token = "";
        if (string.IsNullOrWhiteSpace(value) || value.Length > 2048) return false;
        try { token = Encoding.UTF8.GetString(WebEncoders.Base64UrlDecode(value)); return true; }
        catch (FormatException) { return false; }
    }

    public sealed record RegisterRequest(string? Email, string? Password, string? FirstName = null, string? LastName = null,
        bool AcceptPrivacy = false, string? PrivacyVersion = null);
    public sealed record LoginRequest(string? Email, string? Password);
    public sealed record ConfirmEmailRequest(string? Email, string? Token);
    public sealed record ForgotPasswordRequest(string? Email);
    public sealed record ResendVerificationRequest(string? Email);
    public sealed record ResetPasswordRequest(string? Email, string? Token, string? Password);
}
