using System.Net;
using System.Text.Json;
using Microsoft.Extensions.Configuration;
using ProofPath.Infrastructure.Identity;

namespace ProofPath.Api.Tests;

public sealed class PortableEmailTests
{
    [Theory]
    [InlineData("staging", "candidate@example.test", true)]
    [InlineData("production", "candidate@example.test", false)]
    [InlineData("staging", "candidate@example.com", false)]
    public async Task OwnerTestInboxCannotInterceptProductionOrRealAccountMail(string environment, string account, bool allowed)
    {
        var calls = 0;
        var config = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
        {
            ["Deployment:Platform"] = "Codespaces", ["Deployment:EnvironmentName"] = environment,
            ["Deployment:SyntheticDataOnly"] = "true", ["Email:StagingRecipient"] = "owner@example.com",
            ["Email:ApiKey"] = "synthetic-key", ["Email:SenderAddress"] = "sender@example.test"
        }).Build();
        var sender = new ResendAccountEmailSender(new HttpClient(new Handler(async request =>
        {
            calls++;
            using var json = JsonDocument.Parse(await request.Content!.ReadAsStringAsync());
            Assert.Equal("owner@example.com", json.RootElement.GetProperty("to")[0].GetString());
            Assert.Contains("email=candidate%40example.test", json.RootElement.GetProperty("text").GetString());
            return new HttpResponseMessage(HttpStatusCode.OK);
        })), config);
        var task = sender.SendPasswordResetAsync(account, "https://synthetic.example/reset-password?email=candidate%40example.test&token=synthetic", default);
        if (allowed) await task;
        else await Assert.ThrowsAsync<InvalidOperationException>(() => task);
        Assert.Equal(allowed ? 1 : 0, calls);
    }

    [Fact]
    public async Task AccountMailIsBilingualAndEscapesTheLink()
    {
        const string link = "https://synthetic.example/verify-email?email=a%40example.test&token=synthetic";
        var config = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
            { ["Email:ApiKey"] = "synthetic-key", ["Email:SenderAddress"] = "sender@example.test" }).Build();
        JsonElement sent = default;
        await new ResendAccountEmailSender(new HttpClient(new Handler(async request =>
        {
            sent = JsonDocument.Parse(await request.Content!.ReadAsStringAsync()).RootElement;
            return new HttpResponseMessage(HttpStatusCode.OK);
        })), config).SendVerificationAsync("a@example.test", link, default);
        Assert.Equal("Progress: Verifica tu correo / Verify your email", sent.GetProperty("subject").GetString());
        Assert.Contains(link, sent.GetProperty("text").GetString());
        Assert.Contains(link.Replace("&", "&amp;"), sent.GetProperty("html").GetString());
        Assert.DoesNotContain(link, sent.GetProperty("html").GetString());
    }

    private sealed class Handler(Func<HttpRequestMessage,Task<HttpResponseMessage>> respond) : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request,CancellationToken ct)=>respond(request);
    }
    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task SendsOnlyRequestedAccountActionAndSanitizesProviderErrors(bool success)
    {
        var config=new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string,string?> {
            ["Email:ApiKey"]="synthetic-key",["Email:SenderAddress"]="sender@example.test"
        }).Build();
        var sender=new ResendAccountEmailSender(new HttpClient(new Handler(async request=> {
            Assert.Equal("https://api.resend.com/emails",request.RequestUri!.AbsoluteUri);
            Assert.Equal("synthetic-key",request.Headers.Authorization!.Parameter);
            using var json=JsonDocument.Parse(await request.Content!.ReadAsStringAsync());
            Assert.Equal("recipient@example.test",json.RootElement.GetProperty("to")[0].GetString());
            Assert.Contains("https://synthetic.example/reset-password?token=synthetic",json.RootElement.GetProperty("text").GetString());
            return new HttpResponseMessage(success?HttpStatusCode.OK:HttpStatusCode.BadRequest){Content=new StringContent("private-provider-error")};
        })),config);
        var task=sender.SendPasswordResetAsync("recipient@example.test","https://synthetic.example/reset-password?token=synthetic",default);
        if(success) await task;
        else Assert.DoesNotContain("private-provider-error",(await Assert.ThrowsAsync<IOException>(()=>task)).Message);
    }
}
