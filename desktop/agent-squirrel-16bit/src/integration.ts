import { randomBytes } from "node:crypto";
import { access, constants, mkdir, open, readFile, rm } from "node:fs/promises";
import { homedir } from "node:os";
import { delimiter, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const hookEvents = [
  "userPromptSubmitted", "preToolUse", "postToolUse", "postToolUseFailure",
  "agentStop", "errorOccurred", "sessionEnd", "subagentStart", "subagentStop",
];
const pluginPath = new URL("../opencode-plugin.js", import.meta.url);
const hookPath = new URL("../copilot-hook.mjs", import.meta.url);

interface IntegrationOptions {
  home?: string;
  bashNode?: string;
  pluginFile?: string;
  hookFile?: string;
  powershellHookFile?: string;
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
  const bashNode = options.bashNode ?? "node";
  if (source === "copilot" && install && process.platform !== "win32" && !(await commandExists(bashNode))) {
    throw new Error("Cannot enable the Copilot CLI hook: Node.js was not found on PATH.");
  }
  const content = source === "copilot"
    ? makeHookConfig(
      bashNode,
      options.hookFile ?? fileURLPath(hookPath),
      options.powershellHookFile ?? fileURLPath(new URL("../copilot-hook.ps1", import.meta.url)),
    )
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

async function commandExists(command: string): Promise<boolean> {
  const candidates = command.includes("/") || command.includes("\\")
    ? [command]
    : (process.env.PATH ?? "").split(delimiter).map(directory => join(directory, command));
  for (const candidate of candidates) {
    try {
      await access(candidate, constants.X_OK);
      return true;
    } catch {}
  }
  return false;
}

export function makeHookConfig(nodeCommand: string, hookScript: string, powershellScript: string): string {
  const hooks: Record<string, Array<{ type: string; bash: string; powershell: string; timeoutSec: number }>> = {};
  for (const event of hookEvents) {
    const bashExecutable = bashQuote(nodeCommand);
    const bashScript = bashQuote(hookScript);
    const powershellHook = powershellQuote(powershellScript);
    hooks[event] = [{
      type: "command",
      bash: `if command -v ${bashExecutable} >/dev/null 2>&1 && [ -f ${bashScript} ]; then ${bashExecutable} ${bashScript} '${event}' || :; fi`,
      powershell: `if (Test-Path -LiteralPath ${powershellHook} -PathType Leaf) { try { & ${powershellHook} '${event}' } catch { [Console]::Error.WriteLine($_) } }; exit 0`,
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
