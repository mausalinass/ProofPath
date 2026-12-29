using System.Text.Json.Nodes;

namespace ProofPath.Infrastructure.OpenAi;

internal static class JsonSchema
{
    /// <summary>String field, optionally nullable.</summary>
    public static JsonObject Text(bool nullable = false) => new() { ["type"] = nullable ? new JsonArray("string", "null") : JsonValue.Create("string") };

    /// <summary>String field limited to the given values.</summary>
    public static JsonObject Choice(string[] values) => new() { ["type"] = "string", ["enum"] = Strings(values) };

    /// <summary>Closed object in which every field is required.</summary>
    public static JsonObject Obj(Dictionary<string, JsonNode?> fields) => new()
    {
        ["type"] = "object",
        ["additionalProperties"] = false,
        ["properties"] = new JsonObject(fields),
        ["required"] = Strings(fields.Keys)
    };

    /// <summary>Array of the given item schema.</summary>
    public static JsonObject Arr(JsonObject item) => new() { ["type"] = "array", ["items"] = item };

    /// <summary>JSON array of strings.</summary>
    private static JsonArray Strings(IEnumerable<string> values) => new(values.Select(value => (JsonNode?)JsonValue.Create(value)).ToArray());
}
