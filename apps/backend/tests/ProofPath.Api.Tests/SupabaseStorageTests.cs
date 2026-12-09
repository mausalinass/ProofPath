using System.Net;
using System.Text;
using System.Text.Json;
using ProofPath.Application.Files;
using ProofPath.Infrastructure.Files;

namespace ProofPath.Api.Tests;

public sealed class SupabaseStorageTests
{
    private const string Key = "abcdef0123456789abcdef0123456789";
    private sealed class Handler(Func<HttpRequestMessage, Task<HttpResponseMessage>> respond) : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct) => respond(request);
    }
    private static HttpResponseMessage Json(string body, HttpStatusCode code = HttpStatusCode.OK) =>
        new(code) { Content = new StringContent(body, Encoding.UTF8, "application/json") };
    private static SupabasePrivateFileStore Store(Func<HttpRequestMessage, Task<HttpResponseMessage>> respond) =>
        new(new HttpClient(new Handler(respond)), "https://synthetic.supabase.co", "progress-staging-resumes", "synthetic.legacy.signature");

    [Theory]
    [InlineData("{\"public\":true}")]
    [InlineData("{}")]
    [InlineData("{\"public\":false,\"versioning_enabled\":true}")]
    public async Task RejectsUnsafeBucketsBeforeObjectAccess(string metadata)
    {
        var calls=0; var store=Store(_=> { calls++; return Task.FromResult(Json(metadata)); });
        await Assert.ThrowsAsync<InvalidOperationException>(()=>store.OpenReadAsync(Key,default));
        Assert.Equal(1,calls);
    }

    [Fact]
    public async Task UploadUsesOpaqueKeyAndCannotOverwrite()
    {
        var calls=0;
        var store=Store(async request=> {
            calls++;
            Assert.Equal("synthetic.legacy.signature",request.Headers.Authorization!.Parameter);
            if(request.RequestUri!.AbsolutePath.Contains("/bucket/")) return Json("{\"public\":false}");
            Assert.Equal(HttpMethod.Post,request.Method);
            Assert.EndsWith("/resumes/"+Key,request.RequestUri.AbsolutePath);
            Assert.Equal("false",request.Headers.GetValues("x-upsert").Single());
            Assert.Equal("synthetic document",await request.Content!.ReadAsStringAsync());
            return Json("{}");
        });
        var saved=await store.PutAsync(Key,new MemoryStream("synthetic document"u8.ToArray()),default);
        Assert.Equal(Key,saved.Key); Assert.Equal(18,saved.Length); Assert.Equal(64,saved.Sha256.Length); Assert.Equal(2,calls);
    }

    [Fact]
    public async Task DeletesOnlyExactObjectAndPropagatesFailureForRetry()
    {
        var store=Store(async request=> {
            if(request.Method==HttpMethod.Get) return Json("{\"public\":false}");
            using var body=JsonDocument.Parse(await request.Content!.ReadAsStringAsync());
            Assert.Equal("resumes/"+Key,body.RootElement.GetProperty("prefixes")[0].GetString());
            return Json("provider detail must not escape",HttpStatusCode.ServiceUnavailable);
        });
        var error=await Assert.ThrowsAsync<IOException>(()=>store.DeleteAsync(Key,default));
        Assert.DoesNotContain("provider detail",error.Message);
    }

    [Fact]
    public async Task EnforcesLimitsBeforeUploadAndOnDownload()
    {
        var calls=0;
        var store=Store(_=> {calls++;return Task.FromResult(calls==1?Json("{\"public\":false}"):
            new HttpResponseMessage(HttpStatusCode.OK){Content=new ByteArrayContent(new byte[ResumeLimits.MaxBytes+1])});});
        await Assert.ThrowsAsync<PrivateFileTooLargeException>(()=>store.PutAsync(Key,new MemoryStream(new byte[ResumeLimits.MaxBytes+1]),default));
        Assert.Equal(0,calls);
        await Assert.ThrowsAsync<PrivateFileTooLargeException>(()=>store.OpenReadAsync(Key,default));
    }

    [Fact]
    public async Task RejectsTraversalAndTreatsMissingFileAsMissing()
    {
        var calls=0;var store=Store(request=>{calls++;return Task.FromResult(request.RequestUri!.AbsolutePath.Contains("/bucket/")?
            Json("{\"public\":false}"):Json("{}",HttpStatusCode.NotFound));});
        await Assert.ThrowsAsync<ArgumentException>(()=>store.DeleteAsync("../other",default)); Assert.Equal(0,calls);
        Assert.Null(await store.OpenReadAsync(Key,default));
    }

    [Fact]
    public async Task NewSecretKeyUsesApiKeyHeaderWithoutInvalidBearer()
    {
        var client=new HttpClient(new Handler(request=> {
            Assert.Null(request.Headers.Authorization);
            Assert.Equal("sb_secret_synthetic",request.Headers.GetValues("apikey").Single());
            return Task.FromResult(request.RequestUri!.AbsolutePath.Contains("/bucket/")?Json("{\"public\":false}"):Json("{}",HttpStatusCode.NotFound));
        }));
        var store=new SupabasePrivateFileStore(client,"https://synthetic.supabase.co","progress-staging-resumes","sb_secret_synthetic");
        Assert.Null(await store.OpenReadAsync(Key,default));
    }

    [Theory]
    [InlineData("sb_publishable_synthetic")]
    [InlineData("REPLACE")]
    public void RejectsClientKeysAndPlaceholderCredentials(string key) => Assert.Throws<ArgumentException>(()=>
        new SupabasePrivateFileStore(new HttpClient(),"https://synthetic.supabase.co","progress-staging-resumes",key));
}
