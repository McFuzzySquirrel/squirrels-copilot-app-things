import { test } from "node:test";
import { strict as assert } from "node:assert";
import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { configureIntegration, makeHookConfig } from "../dist-server/integration.js";
import { createCompanionServer } from "../dist-server/server.js";

test("Copilot hook commands quote paths and fail open when the helper is missing", () => {
  const config = JSON.parse(makeHookConfig(
    "/tmp/squirrel's node",
    "/tmp/helper's hook.mjs",
    "C:\\Users\\Squirrel\\Agent Squirrel\\copilot-hook.ps1",
  ));
  const hook = config.hooks.preToolUse[0];
  assert.match(hook.bash, /\\'/);
  assert.match(hook.bash, /command -v/);
  assert.match(hook.bash, / \|\| :;/);
  assert.match(hook.powershell, /Agent Squirrel/);
  assert.doesNotMatch(hook.powershell, /squirrel's node/);
  assert.match(hook.powershell, /exit 0$/);
  assert.equal(hook.timeoutSec, 2);
});

test("integration installation never overwrites a file and removes only its own contents", async t => {
  const root = await mkdtemp(join(tmpdir(), "squirrel-integration-"));
  const home = join(root, "home");
  const pluginFile = join(root, "plugin.js");
  const hookFile = join(root, "hook.mjs");
  const previousCopilotHome = process.env.COPILOT_HOME;
  const previousOpenCodeDir = process.env.OPENCODE_CONFIG_DIR;
  process.env.COPILOT_HOME = join(root, "copilot");
  process.env.OPENCODE_CONFIG_DIR = join(root, "opencode");
  await t.after(async () => {
    if (previousCopilotHome === undefined) delete process.env.COPILOT_HOME;
    else process.env.COPILOT_HOME = previousCopilotHome;
    if (previousOpenCodeDir === undefined) delete process.env.OPENCODE_CONFIG_DIR;
    else process.env.OPENCODE_CONFIG_DIR = previousOpenCodeDir;
    await rm(root, { recursive: true, force: true });
  });
  await writeFile(pluginFile, "export default {};");
  await writeFile(hookFile, "");

  const powershellHookFile = join(root, "copilot-hook.ps1");
  await writeFile(powershellHookFile, "# powershell hook");
  const options = { home, pluginFile, hookFile, powershellHookFile, bashNode: process.execPath };
  const installed = await configureIntegration("copilot", true, options);
  assert.match(installed, /copilot enabled/);
  const hookPath = join(root, "copilot", "hooks", "agent-squirrel-16bit-desktop.json");
  const saved = await readFile(hookPath, "utf8");
  assert.match(saved, /hook\.mjs/);
  await assert.rejects(configureIntegration("copilot", true, options), /Existing files are never overwritten/);
  await assert.rejects(configureIntegration("copilot", false, { ...options, bashNode: "/different/node" }), /differs from the installed integration/);
  await configureIntegration("copilot", false, options);
  await assert.rejects(readFile(hookPath, "utf8"), { code: "ENOENT" });

  await configureIntegration("opencode", true, options);
  const opencodePath = join(root, "opencode", "plugin", "agent-squirrel-16bit-desktop.js");
  assert.equal(await readFile(opencodePath, "utf8"), "export default {};");
  await configureIntegration("opencode", false, options);
});

test("Copilot hook sends only minimal local activity to the bridge", async t => {
  const root = await mkdtemp(join(tmpdir(), "squirrel-hook-"));
  const dataDir = join(root, ".agent-squirrel-16bit-desktop");
  const app = await createCompanionServer({ dataDir, webRoot: root });
  t.after(async () => {
    await app.close();
    await rm(root, { recursive: true, force: true });
  });

  const helper = fileURLToPath(new URL("../copilot-hook.mjs", import.meta.url));
  const powershellHookFile = fileURLToPath(new URL("../copilot-hook.ps1", import.meta.url));
  const runHook = (name, payload) => new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [helper, name], {
      env: { ...process.env, HOME: root, USERPROFILE: root },
      stdio: ["pipe", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    child.stdout.setEncoding("utf8").on("data", chunk => { stdout += chunk; });
    child.stderr.setEncoding("utf8").on("data", chunk => { stderr += chunk; });
    child.once("error", reject);
    child.once("close", status => resolve({ status, stdout, stderr }));
    child.stdin.end(JSON.stringify(payload));
  });
  const started = await runHook("userPromptSubmitted", {
    sessionId: "copilot-session",
    timestamp: 1,
    prompt: "must not be forwarded",
  });
  assert.equal(started.status, 0, started.stderr);
  const stopped = await runHook("agentStop", {
    sessionId: "copilot-session",
    timestamp: 2,
    result: "private result",
  });
  assert.equal(stopped.status, 0, stopped.stderr);
  assert.deepEqual(app.store.getStatus(), {
    activity: "done",
    label: "All done!",
    activeTools: 0,
    activeSubagents: 0,
    acorns: 0,
  });
});

test("generated Copilot bash hook delivers events through the app bridge", async t => {
  if (process.platform === "win32") {
    t.skip("bash is not available on Windows");
    return;
  }
  const root = await mkdtemp(join(tmpdir(), "squirrel-bash-hook-"));
  const app = await createCompanionServer({ dataDir: join(root, ".agent-squirrel-16bit-desktop"), webRoot: root });
  t.after(async () => {
    await app.close();
    await rm(root, { recursive: true, force: true });
  });
  const helper = fileURLToPath(new URL("../copilot-hook.mjs", import.meta.url));
  const powershell = fileURLToPath(new URL("../copilot-hook.ps1", import.meta.url));
  const hook = JSON.parse(makeHookConfig(process.execPath, helper, powershell)).hooks.userPromptSubmitted[0].bash;
  const result = await new Promise((resolve, reject) => {
    const child = spawn("bash", ["-c", hook], {
      env: { ...process.env, HOME: root, USERPROFILE: root },
      stdio: ["pipe", "pipe", "pipe"],
    });
    let stderr = "";
    child.stderr.setEncoding("utf8").on("data", chunk => { stderr += chunk; });
    child.once("error", reject);
    child.once("close", status => resolve({ status, stderr }));
    child.stdin.end(JSON.stringify({ sessionId: "cli-hook-test", timestamp: 1 }));
  });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(app.store.getStatus().activity, "thinking");
});

test("PowerShell Copilot hook has a native Node-free bridge sender", async () => {
  const hook = await readFile(new URL("../copilot-hook.ps1", import.meta.url), "utf8");
  assert.match(hook, /ConvertFrom-Json/);
  assert.match(hook, /HttpClient/);
  assert.match(hook, /X-Squirrel-Token/);
  assert.doesNotMatch(hook, /node\.exe|process\.execPath/);
});
