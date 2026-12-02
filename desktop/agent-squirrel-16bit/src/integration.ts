import { randomBytes } from "node:crypto";
import { mkdir, open, readFile, rm } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const hookEvents = [
  "userPromptSubmitted", "preToolUse", "postToolUse", "postToolUseFailure",
  "agentStop", "errorOccurred", "sessionEnd", "subagentStart", "subagentStop",
];
const pluginPath = new URL("../opencode-plugin.js", import.meta.url);
const hookPath = new URL("../copilot-hook.mjs", import.meta.url);

interface IntegrationOptions {
  home?: string;
  execPath?: string;
  pluginFile?: string;
  hookFile?: string;
}

export async function configureIntegration(
  source: unknown,
  install: unknown,
  options: IntegrationOptions = {},
): Promise<string> {
  if ((source !== "copilot" && source !== "opencode") || typeof install !== "boolean") {
    throw new Error("Invalid integration request");
  }
  const home = options.home ?? homedir();
  const target = source === "copilot"
    ? join(process.env.COPILOT_HOME ?? join(home, ".copilot"), "hooks", "agent-squirrel-16bit-desktop.json")
    : join(
      process.env.OPENCODE_CONFIG_DIR
        ?? join(process.env.XDG_CONFIG_HOME ?? join(home, ".config"), "opencode"),
      "plugin",
      "agent-squirrel-16bit-desktop.js",
    );
  const content = source === "copilot"
    ? makeHookConfig(options.execPath ?? process.execPath, options.hookFile ?? fileURLPath(hookPath))
    : await readFile(options.pluginFile ?? fileURLPath(pluginPath), "utf8");

  if (install) {
    await writeNew(target, content);
  } else {
    let current: string;
    try {
      current = await readFile(target, "utf8");
    } catch (error) {
      throw new Error(`Cannot read ${target}: ${messageOf(error)}`);
    }
    if (current !== content) {
      throw new Error(`${target} differs from the installed integration; remove it manually after reviewing it.`);
    }
    await rm(target);
  }
  return `${source} ${install ? "enabled" : "removed"}. Restart the CLI to apply the change.`;
}

export function makeHookConfig(executable: string, hookScript: string): string {
  const hooks: Record<string, Array<{ type: string; bash: string; powershell: string; timeoutSec: number }>> = {};
  for (const event of hookEvents) {
    const bashExecutable = bashQuote(executable);
    const bashScript = bashQuote(hookScript);
    const powershellExecutable = powershellQuote(executable);
    const powershellScript = powershellQuote(hookScript);
    hooks[event] = [{
      type: "command",
      bash: `if [ -x ${bashExecutable} ] && [ -f ${bashScript} ]; then ${bashExecutable} ${bashScript} '${event}' || :; fi`,
      powershell: `if ((Test-Path -LiteralPath ${powershellExecutable} -PathType Leaf) -and (Test-Path -LiteralPath ${powershellScript} -PathType Leaf)) { try { & ${powershellExecutable} ${powershellScript} '${event}' } catch { [Console]::Error.WriteLine($_) } }; exit 0`,
      timeoutSec: 2,
    }];
  }
  return `${JSON.stringify({ version: 1, hooks }, null, 2)}\n`;
}

async function writeNew(path: string, content: string): Promise<void> {
  await mkdir(dirname(path), { recursive: true, mode: 0o700 });
  let file;
  try {
    file = await open(path, "wx", 0o600);
  } catch (error) {
    throw new Error(`Cannot create ${path}: ${messageOf(error)}. Existing files are never overwritten.`);
  }
  try {
    await file.writeFile(content);
    await file.sync();
  } catch (error) {
    await file.close();
    await rm(path, { force: true });
    throw error;
  }
  await file.close();
}

function bashQuote(value: string): string {
  return `'${value.replaceAll("'", "'\\''")}'`;
}

function powershellQuote(value: string): string {
  return `'${value.replaceAll("'", "''")}'`;
}

function fileURLPath(value: URL): string {
  return fileURLToPath(value);
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function createBridgeToken(): string {
  return randomBytes(32).toString("hex");
}
