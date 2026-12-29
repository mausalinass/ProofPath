using System.Security.Claims;
using System.Threading.RateLimiting;
using Amazon.SimpleEmailV2;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.RateLimiting;
using ProofPath.Infrastructure.Identity;
using ProofPath.Infrastructure.Persistence;

namespace ProofPath.Api.Startup;

internal static class AccountServices
{
    /// <summary>Registers user accounts with the password, lockout and email confirmation policy.</summary>
    public static void AddAccountIdentity(this WebApplicationBuilder builder)
    {
        builder.Services.AddIdentityCore<ApplicationUser>(options =>
        {
            options.User.RequireUniqueEmail = true;
            options.Password.RequiredLength = 12;
            options.Password.RequiredUniqueChars = 4;
            options.Password.RequireDigit = true;
            options.Password.RequireLowercase = true;
            options.Password.RequireUppercase = true;
            options.Password.RequireNonAlphanumeric = true;
            options.Lockout.AllowedForNewUsers = true;
            options.Lockout.MaxFailedAccessAttempts = 5;
            options.Lockout.DefaultLockoutTimeSpan = TimeSpan.FromMinutes(15);
            options.SignIn.RequireConfirmedEmail = builder.Configuration.GetValue<bool?>("Auth:RequireConfirmedEmail")
                ?? !builder.Environment.IsLocal();
        }).AddEntityFrameworkStores<ProofPathDbContext>().AddSignInManager<SignInManager<ApplicationUser>>().AddDefaultTokenProviders();
        builder.Services.Configure<DataProtectionTokenProviderOptions>(options => options.TokenLifespan = TimeSpan.FromHours(2));
    }

    /// <summary>Registers the configured account email sender; local and email-disabled hosts send nothing.</summary>
    public static void AddAccountEmail(this WebApplicationBuilder builder)
    {
        if (builder.Environment.IsLocal() || !builder.Configuration.GetValue<bool>("Email:Enabled"))
            builder.Services.AddSingleton<IAccountEmailSender, DisabledAccountEmailSender>();
        else if (string.Equals(builder.Configuration["Email:Provider"], "Resend", StringComparison.OrdinalIgnoreCase))
            builder.Services.AddSingleton<IAccountEmailSender>(_ => new ResendAccountEmailSender(
                new HttpClient(new HttpClientHandler { AllowAutoRedirect = false }) { Timeout = TimeSpan.FromSeconds(30) }, builder.Configuration));
        else
        {
            builder.Services.AddSingleton<IAmazonSimpleEmailServiceV2>(_ => new AmazonSimpleEmailServiceV2Client());
            builder.Services.AddSingleton<IAccountEmailSender, SesAccountEmailSender>();
        }
    }

    /// <summary>Registers cookie sign-in; sessions end as soon as the account's security stamp changes.</summary>
    public static void AddSessionCookies(this WebApplicationBuilder builder)
    {
        builder.Services.AddAuthentication(IdentityConstants.ApplicationScheme).AddCookie(IdentityConstants.ApplicationScheme, options =>
        {
            options.Cookie.HttpOnly = true;
            options.Cookie.Name = builder.Environment.IsLocal() ? "ProofPath" : "__Host-ProofPath";
            options.Cookie.Path = "/";
            options.Cookie.IsEssential = true;
            options.Cookie.SameSite = SameSiteMode.Lax;
            options.Cookie.SecurePolicy = builder.Environment.IsLocal() ? CookieSecurePolicy.SameAsRequest : CookieSecurePolicy.Always;
            options.ExpireTimeSpan = TimeSpan.FromHours(8);
            options.SlidingExpiration = true;
            options.Events.OnValidatePrincipal = async context =>
            {
                var users = context.HttpContext.RequestServices.GetRequiredService<UserManager<ApplicationUser>>();
                var id = context.Principal?.FindFirstValue(ClaimTypes.NameIdentifier);
                var user = id is null ? null : await users.FindByIdAsync(id);
                var stamp = context.Principal?.FindFirstValue(users.Options.ClaimsIdentity.SecurityStampClaimType);
                if (user is null || stamp != await users.GetSecurityStampAsync(user))
                {
                    context.RejectPrincipal();
                    await context.HttpContext.SignOutAsync(IdentityConstants.ApplicationScheme);
                }
            };
            options.Events.OnRedirectToLogin = context => { context.Response.StatusCode = 401; return Task.CompletedTask; };
            options.Events.OnRedirectToAccessDenied = context => { context.Response.StatusCode = 403; return Task.CompletedTask; };
        });
        builder.Services.AddAuthorization();
    }

    /// <summary>Registers the antiforgery token and the per-address limit for account endpoints.</summary>
    public static void AddFormProtection(this WebApplicationBuilder builder)
    {
        builder.Services.AddAntiforgery(options =>
        {
            options.HeaderName = "X-CSRF-TOKEN";
            options.Cookie.HttpOnly = true;
            options.Cookie.Name = builder.Environment.IsLocal() ? "ProofPath-Csrf" : "__Host-ProofPath-Csrf";
            options.Cookie.Path = "/";
            options.Cookie.SameSite = SameSiteMode.Lax;
            options.Cookie.SecurePolicy = builder.Environment.IsLocal() ? CookieSecurePolicy.SameAsRequest : CookieSecurePolicy.Always;
        });
        builder.Services.AddRateLimiter(options =>
        {
            options.RejectionStatusCode = 429;
            options.AddPolicy("auth", context => RateLimitPartition.GetFixedWindowLimiter(context.Connection.RemoteIpAddress?.ToString() ?? "unknown", _ => new FixedWindowRateLimiterOptions
            {
                PermitLimit = builder.Configuration.GetValue("Security:AuthRequestsPerMinute", 20),
                Window = TimeSpan.FromMinutes(1),
                QueueLimit = 0
            }));
        });
    }
}
