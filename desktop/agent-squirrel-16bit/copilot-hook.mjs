import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";

const eventName = process.argv[2];
const eventKinds = {
  userPromptSubmitted: payload => payload.agentId === undefined ? "start" : undefined,
  preToolUse: () => "tool_start",
  postToolUse: () => "tool_end",
  postToolUseFailure: () => "tool_end",
  agentStop: payload => payload.agentId === undefined ? "stop" : undefined,
  errorOccurred: payload => payload.agentId === undefined ? "failure" : undefined,
  sessionEnd: () => "end",
  subagentStart: () => "subagent_start",
  subagentStop: () => "subagent_end",
};

async function main() {
  const chunks = [];
  let size = 0;
  for await (const chunk of process.stdin) {
    size += chunk.length;
    if (size > 1_048_576) throw new Error("Hook input is too large");
    chunks.push(chunk);
  }
  const payload = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  if (!payload || typeof payload.sessionId !== "string" || !payload.sessionId) {
    throw new Error("Hook has no session ID");
  }
  const kind = eventKinds[eventName]?.(payload);
  if (!kind) return;

  let bridge;
  try {
    bridge = JSON.parse(await readFile(join(homedir(), ".agent-squirrel-16bit-desktop", "bridge.json"), "utf8"));
  } catch (error) {
    if (error.code === "ENOENT") return;
    throw new Error(`Cannot read bridge: ${error.message}`);
  }
  const event = {
    source: "copilot",
    session: payload.sessionId,
    kind,
    id: randomUUID(),
    timestamp: Number.isSafeInteger(payload.timestamp) ? payload.timestamp : Date.now(),
    tool: typeof payload.toolName === "string" ? payload.toolName : "",
  };
  try {
    const response = await fetch(`http://127.0.0.1:${bridge.port}/event`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-squirrel-token": bridge.token },
      body: JSON.stringify(event),
      signal: AbortSignal.timeout(500),
    });
    if (!response.ok) throw new Error(`Bridge rejected the event: ${response.status}`);
  } catch (error) {
    if (error.cause?.code !== "ECONNREFUSED") throw error;
  }
}

main().catch(error => {
  console.error(`Agent Squirrel hook: ${error.message}`);
  process.exitCode = 1;
});
