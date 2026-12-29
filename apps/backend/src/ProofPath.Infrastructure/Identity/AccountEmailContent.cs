using System.Net;

namespace ProofPath.Infrastructure.Identity;

/// <summary>Subject and body of an account email, in Spanish and English because it is sent before a language is known.</summary>
internal sealed record AccountEmailContent(string Subject, string Text, string Html)
{
    /// <summary>Email with the link that verifies a new account.</summary>
    public static AccountEmailContent Verification(string link) => Build(link, "Verifica tu correo", "Verify your email",
        "Si no creaste una cuenta, ignora este mensaje.", "If you did not create an account, ignore this message.");

    /// <summary>Email with the link that sets a new password.</summary>
    public static AccountEmailContent PasswordReset(string link) => Build(link, "Restablece tu contraseña", "Reset your password",
        "Si no lo solicitaste, ignora este mensaje: tu contraseña no cambia.", "If you did not request it, ignore this message: your password does not change.");

    /// <summary>Combines both languages, escaping the link in the HTML version.</summary>
    private static AccountEmailContent Build(string link, string spanish, string english, string spanishNote, string englishNote)
    {
        const string spanishExpiry = "El enlace caduca en 2 horas.";
        const string englishExpiry = "The link expires in 2 hours.";
        var url = WebUtility.HtmlEncode(link);
        return new($"{ProductBrand.Name}: {spanish} / {english}",
            $"{spanish}: {link}\n\n{spanishExpiry} {spanishNote}\n\n---\n\n{english}: {link}\n\n{englishExpiry} {englishNote}",
            $"<p><a href=\"{url}\">{WebUtility.HtmlEncode(spanish)}</a></p><p>{spanishExpiry} {WebUtility.HtmlEncode(spanishNote)}</p><hr>" +
            $"<p lang=\"en\"><a href=\"{url}\">{english}</a></p><p lang=\"en\">{englishExpiry} {englishNote}</p>");
    }
}
