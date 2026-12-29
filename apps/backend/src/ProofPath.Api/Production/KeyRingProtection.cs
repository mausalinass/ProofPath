using System.Security.Cryptography;
using System.Security.Cryptography.X509Certificates;
using System.Text;
using System.Xml.Linq;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.DataProtection.XmlEncryption;
using Microsoft.EntityFrameworkCore;
using ProofPath.Infrastructure.Persistence;

namespace ProofPath.Api.Production;

public static class KeyRingProtection
{
    private static readonly XNamespace ProtectionNamespace = "http://schemas.asp.net/2015/03/dataProtection";

    /// <summary>Encrypts the session key ring with the configured certificate; throws when encryption is required but not configured.</summary>
    public static void Configure(IDataProtectionBuilder builder, IConfiguration configuration)
    {
        var path = configuration["DataProtection:CertificatePath"];
        if (string.IsNullOrWhiteSpace(path))
        {
            if (configuration.GetValue<bool>("DataProtection:RequireEncryptedKeyRing"))
                throw new InvalidOperationException("A private key-encryption certificate is required.");
            return;
        }
        var certificate = Load(configuration);
        builder.ProtectKeysWithCertificate(certificate).UnprotectKeysWithAnyCertificate(certificate);
    }

    /// <summary>Loads the key-encryption certificate; throws unless it has a private RSA key of at least 3072 bits.</summary>
    public static X509Certificate2 Load(IConfiguration configuration)
    {
        var path = configuration["DataProtection:CertificatePath"];
        var password = configuration["DataProtection:CertificatePassword"];
        if (string.IsNullOrWhiteSpace(path) || !Path.IsPathFullyQualified(path) || string.IsNullOrWhiteSpace(password))
            throw new InvalidOperationException("Configure a private certificate path and password.");
        var certificate = X509CertificateLoader.LoadPkcs12FromFile(path, password, X509KeyStorageFlags.EphemeralKeySet);
        if (!certificate.HasPrivateKey || certificate.GetRSAPrivateKey() is not { } rsa)
            throw new InvalidOperationException("The key-encryption certificate requires a private RSA key.");
        using (rsa)
            if (rsa.KeySize < 3072) throw new InvalidOperationException("Use a key-encryption certificate of at least 3072 bits.");
        return certificate;
    }

    // Uses the framework certificate encryptor and its XML envelope format. Key IDs,
    // activation dates and key material remain the same: existing cookies still work.
    public static XElement WrapExisting(XElement source, IXmlEncryptor encryptor)
    {
        var result = new XElement(source);
        foreach (var secret in result.DescendantsAndSelf().Where(element =>
            (string?)element.Attribute(ProtectionNamespace + "requiresEncryption") == "true").ToArray())
        {
            var wrapped = encryptor.Encrypt(new XElement(secret));
            secret.ReplaceWith(new XElement(ProtectionNamespace + "encryptedSecret",
                new XAttribute("decryptorType", wrapped.DecryptorType.AssemblyQualifiedName!), wrapped.EncryptedElement));
        }
        return result;
    }

    /// <summary>Writes a private SQL file that encrypts the plain keys of synthetic staging; it does not change the database.</summary>
    public static async Task PrepareStagingSqlAsync(IServiceProvider services, IConfiguration configuration, IHostEnvironment environment)
    {
        if (environment.EnvironmentName != "Staging" || configuration["Deployment:EnvironmentName"] != "staging" ||
            !configuration.GetValue<bool>("Deployment:SyntheticDataOnly") || configuration["Deployment:Platform"] != "Codespaces")
            throw new InvalidOperationException("Key-ring maintenance is restricted to synthetic Codespaces staging.");
        using var certificate = Load(configuration);
        var encryptor = new CertificateXmlEncryptor(certificate, services.GetRequiredService<ILoggerFactory>());
        await using var scope = services.CreateAsyncScope();
        var database = scope.ServiceProvider.GetRequiredService<ProofPathDbContext>();
        var keys = await database.DataProtectionKeys.AsNoTracking().OrderBy(key => key.Id).ToArrayAsync();
        if (keys.Length == 0) throw new InvalidOperationException("Do not replace an empty or unexpected key ring.");
        var sql = new StringBuilder("BEGIN; SET LOCAL lock_timeout='3s';\nDO $protect_keys$ DECLARE changed integer; BEGIN\n");
        var count = 0;
        foreach (var key in keys)
        {
            var original = key.Xml ?? throw new InvalidOperationException("Invalid key-ring record.");
            var source = XElement.Parse(original);
            if (!source.DescendantsAndSelf().Any(element => (string?)element.Attribute(ProtectionNamespace + "requiresEncryption") == "true")) continue;
            var encrypted = WrapExisting(source, encryptor).ToString(SaveOptions.DisableFormatting);
            if (encrypted.Contains("<masterKey", StringComparison.Ordinal)) throw new InvalidOperationException("Unprotected material remains.");
            var hash = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(original))).ToLowerInvariant();
            // Only ciphertext and a compare-and-swap checksum are written. The API
            // keeps SELECT/INSERT only; the owner applies this bounded transaction.
            sql.Append($"UPDATE public.\"DataProtectionKeys\" SET \"Xml\"='{encrypted.Replace("'", "''")}' WHERE \"Id\"={key.Id} AND encode(sha256(convert_to(\"Xml\",'UTF8')),'hex')='{hash}';\n");
            sql.Append("GET DIAGNOSTICS changed = ROW_COUNT; IF changed <> 1 THEN RAISE EXCEPTION 'Key-ring changed; transaction cancelled'; END IF;\n");
            count++;
        }
        sql.Append("END $protect_keys$; COMMIT; SELECT count(*) AS key_records, count(*) FILTER (WHERE \"Xml\" LIKE '%<masterKey%') AS plaintext_records FROM public.\"DataProtectionKeys\";\n");
        var output = configuration["DataProtection:MaintenanceSqlPath"];
        if (string.IsNullOrWhiteSpace(output) || !Path.IsPathFullyQualified(output)) throw new InvalidOperationException("Configure the private maintenance output path.");
        await using var file = new FileStream(output, FileMode.CreateNew, FileAccess.Write, FileShare.None);
        if (!OperatingSystem.IsWindows()) File.SetUnixFileMode(output, UnixFileMode.UserRead | UnixFileMode.UserWrite);
        await file.WriteAsync(Encoding.UTF8.GetBytes(sql.ToString()));
        Console.WriteLine($"Encrypted key-ring maintenance prepared; records to wrap: {count}. No credentials printed.");
    }
}
