namespace ProofPath.Infrastructure.Resumes;

/// <summary>Stops calling the AI provider for one minute after three consecutive transient failures.</summary>
public sealed class ProviderCircuit
{
    private int failures;
    private long reopenTicks;
    public bool IsOpen => DateTime.UtcNow.Ticks < Interlocked.Read(ref reopenTicks);

    /// <summary>Records a successful call and closes the circuit.</summary>
    public void Success() { Interlocked.Exchange(ref failures, 0); Interlocked.Exchange(ref reopenTicks, 0); }

    /// <summary>Records a transient failure, opening the circuit at the third.</summary>
    public void Failure()
    {
        if (Interlocked.Increment(ref failures) >= 3) Interlocked.Exchange(ref reopenTicks, DateTime.UtcNow.AddMinutes(1).Ticks);
    }
}
