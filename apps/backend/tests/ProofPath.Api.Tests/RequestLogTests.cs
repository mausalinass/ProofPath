using System.Collections.Concurrent;
using Microsoft.AspNetCore.Hosting;
using Microsoft.Extensions.Logging;

namespace ProofPath.Api.Tests;

[Collection("PostgreSQL API")]
public sealed class RequestLogTests(ApiFixture fixture)
{
    [Theory]
    [InlineData("GET", "HTTP GET completed")]
    [InlineData("FORGED-BY-CLIENT", "HTTP OTHER completed")]
    public async Task OnlyKnownMethodNamesReachTheRequestLog(string method, string expected)
    {
        var logs = new CaptureLogs();
        using var app = fixture.Factory.WithWebHostBuilder(builder => builder.ConfigureLogging(logging => logging.AddProvider(logs).AddFilter<CaptureLogs>(null, LogLevel.Information)));
        using var client = app.CreateClient();
        using var response = await client.SendAsync(new HttpRequestMessage(new HttpMethod(method), "/health"));
        // The entry is written after the response, so it may arrive slightly later.
        for (var attempt = 0; attempt < 100 && logs.Messages.IsEmpty; attempt++) await Task.Delay(20);
        Assert.Contains(logs.Messages, message => message.StartsWith(expected, StringComparison.Ordinal));
        Assert.DoesNotContain(logs.Messages, message => message.Contains("FORGED-BY-CLIENT"));
    }

    // Captures only the application's own request log, not the framework's.
    private sealed class CaptureLogs : ILoggerProvider
    {
        public ConcurrentQueue<string> Messages { get; } = new();
        public ILogger CreateLogger(string categoryName) => new Logger(categoryName == "ProofPath.Request" ? Messages : new());
        public void Dispose() { }
        private sealed class Logger(ConcurrentQueue<string> messages) : ILogger
        {
            public IDisposable? BeginScope<TState>(TState state) where TState : notnull => null;
            public bool IsEnabled(LogLevel level) => true;
            public void Log<TState>(LogLevel level, EventId id, TState state, Exception? exception, Func<TState, Exception?, string> formatter) =>
                messages.Enqueue(formatter(state, exception));
        }
    }
}
