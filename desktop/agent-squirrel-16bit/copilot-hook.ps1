$ErrorActionPreference = "Stop"

try {
    $inputText = [Console]::In.ReadToEnd()
    if ($inputText.Length -gt 1048576) { exit 0 }
    $payload = $inputText | ConvertFrom-Json
    if ([string]::IsNullOrWhiteSpace($payload.sessionId)) { exit 0 }

    $agentId = $payload.agentId
    $kind = switch ($args[0]) {
        "userPromptSubmitted" { if ($null -eq $agentId) { "start" } }
        "preToolUse" { "tool_start" }
        "postToolUse" { "tool_end" }
        "postToolUseFailure" { "tool_end" }
        "agentStop" { if ($null -eq $agentId) { "stop" } }
        "errorOccurred" { if ($null -eq $agentId) { "failure" } }
        "sessionEnd" { "end" }
        "subagentStart" { "subagent_start" }
        "subagentStop" { "subagent_end" }
    }
    if ([string]::IsNullOrEmpty($kind)) { exit 0 }

    $home = if ($env:USERPROFILE) { $env:USERPROFILE } else { $HOME }
    $bridgePath = Join-Path $home ".agent-squirrel-16bit-desktop\bridge.json"
    if (-not (Test-Path -LiteralPath $bridgePath -PathType Leaf)) { exit 0 }
    $bridge = Get-Content -LiteralPath $bridgePath -Raw | ConvertFrom-Json
    if ($bridge.port -lt 1 -or $bridge.port -gt 65535 -or $bridge.token -notmatch "^[a-f0-9]{64}$") { exit 0 }

    $timestamp = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
    if ($payload.timestamp -is [long] -or $payload.timestamp -is [int]) {
        $timestamp = [long]$payload.timestamp
    }
    $tool = if ($payload.toolName -is [string]) { $payload.toolName } else { "" }
    $event = @{
        source = "copilot"
        session = [string]$payload.sessionId
        kind = $kind
        id = [guid]::NewGuid().ToString()
        timestamp = $timestamp
        tool = $tool
    } | ConvertTo-Json -Compress

    $client = [System.Net.Http.HttpClient]::new()
    try {
        $client.Timeout = [TimeSpan]::FromMilliseconds(500)
        $content = [System.Net.Http.StringContent]::new($event, [System.Text.Encoding]::UTF8, "application/json")
        $request = [System.Net.Http.HttpRequestMessage]::new(
            [System.Net.Http.HttpMethod]::Post,
            "http://127.0.0.1:$($bridge.port)/event"
        )
        $request.Headers.Add("X-Squirrel-Token", $bridge.token)
        $request.Content = $content
        $response = $client.SendAsync($request).GetAwaiter().GetResult()
        if (-not $response.IsSuccessStatusCode) {
            [Console]::Error.WriteLine("Agent Squirrel hook: bridge returned HTTP $([int]$response.StatusCode)")
        }
        $response.Dispose()
        $request.Dispose()
    } finally {
        $client.Dispose()
    }
} catch {
    [Console]::Error.WriteLine("Agent Squirrel hook: $($_.Exception.Message)")
}

exit 0
