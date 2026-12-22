using System.Security.Cryptography;
using System.Security.Cryptography.X509Certificates;
using System.Xml.Linq;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.DataProtection.KeyManagement;
using Microsoft.AspNetCore.DataProtection.Repositories;
using Microsoft.AspNetCore.DataProtection.XmlEncryption;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using ProofPath.Api.Production;

namespace ProofPath.Api.Tests;

public sealed class KeyRingProtectionTests
{
    private sealed class Repository : IXmlRepository
    {
        public List<XElement> Elements { get; } = [];
        public IReadOnlyCollection<XElement> GetAllElements() => Elements.Select(item => new XElement(item)).ToArray();
        public void StoreElement(XElement element, string friendlyName) => Elements.Add(new XElement(element));
    }

    private static ServiceProvider Provider(Repository repository, X509Certificate2? certificate = null)
    {
        var services = new ServiceCollection();
        services.AddLogging();
        var protection = services.AddDataProtection().SetApplicationName("key-ring-regression");
        services.Configure<KeyManagementOptions>(options => options.XmlRepository = repository);
        if (certificate is not null) protection.ProtectKeysWithCertificate(certificate).UnprotectKeysWithAnyCertificate(certificate);
        return services.BuildServiceProvider();
    }

    [Fact]
    public void RewrappingPreservesExistingPayloadAndRestartAndNewKeysAreEncrypted()
    {
        using var rsa = RSA.Create(3072);
        var request = new CertificateRequest("CN=synthetic-key-encryption", rsa, HashAlgorithmName.SHA256, RSASignaturePadding.Pkcs1);
        using var certificate = request.CreateSelfSigned(DateTimeOffset.UtcNow.AddMinutes(-1), DateTimeOffset.UtcNow.AddDays(1));
        var repository = new Repository();
        string payload;
        using (var original = Provider(repository)) payload = original.GetRequiredService<IDataProtectionProvider>().CreateProtector("session").Protect("synthetic-existing-session");
        var ids = repository.Elements.Select(key => (string?)key.Attribute("id")).ToArray();
        var encryptor = new CertificateXmlEncryptor(certificate, NullLoggerFactory.Instance);
        for (var i = 0; i < repository.Elements.Count; i++) repository.Elements[i] = KeyRingProtection.WrapExisting(repository.Elements[i], encryptor);
        Assert.Equal(ids, repository.Elements.Select(key => (string?)key.Attribute("id")));
        Assert.All(repository.Elements, key => Assert.DoesNotContain("<masterKey", key.ToString()));
        using (var restarted = Provider(repository, certificate))
        {
            Assert.Equal("synthetic-existing-session", restarted.GetRequiredService<IDataProtectionProvider>().CreateProtector("session").Unprotect(payload));
            restarted.GetRequiredService<IKeyManager>().CreateNewKey(DateTimeOffset.UtcNow, DateTimeOffset.UtcNow.AddDays(1));
        }
        Assert.All(repository.Elements, key => Assert.DoesNotContain("<masterKey", key.ToString()));
        using var again = Provider(repository, certificate);
        Assert.Equal("synthetic-existing-session", again.GetRequiredService<IDataProtectionProvider>().CreateProtector("session").Unprotect(payload));
    }
}
