import { test } from "node:test";
import { strict as assert } from "node:assert";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import plugin from "./src-tauri/src/opencode.js";

test("v1 adapter forwards minimal activity and child counts without blocking hooks", async t => {
  const home = await mkdtemp(join(tmpdir(), "squirrel-plugin-"));
  const previousHome = process.env.HOME;
  const previousFetch = globalThis.fetch;
  t.after(async () => {
    process.env.HOME = previousHome;
    globalThis.fetch = previousFetch;
    await rm(home, { recursive: true, force: true });
  });

  process.env.HOME = home;
  await mkdir(join(home, ".agent-squirrel-16bit-desktop"));
  await writeFile(join(home, ".agent-squirrel-16bit-desktop", "bridge.json"), JSON.stringify({ port: 4321, token: "secret" }));
  const events = [];
  globalThis.fetch = async (url, options) => {
    assert.equal(url, "http://127.0.0.1:4321/event");
    events.push(JSON.parse(options.body));
    return { ok: true };
  };
  const hooks = await plugin.server({
    client: { session: { get: async ({ path }) => ({ data: path.id === "child" ? { parentID: "root" } : {} }) } },
  });
  await hooks.event({ event: { type: "session.status", properties: { sessionID: "root", status: { type: "busy" }, prompt: "private" } } });
  await hooks["tool.execute.before"]({ sessionID: "root", tool: "read", args: { path: "private" } });
  await hooks.event({ event: { type: "session.status", properties: { sessionID: "root", status: { type: "idle" } } } });
  await hooks.event({ event: { type: "session.status", properties: { sessionID: "child", status: { type: "busy" } } } });
  await hooks.event({ event: { type: "session.status", properties: { sessionID: "child", status: { type: "idle" } } } });
  for (let i = 0; i < 50 && events.length < 5; i++) await new Promise(resolve => setTimeout(resolve, 10));
  assert.deepEqual(events.filter(event => !event.kind.startsWith("subagent")).map(event => event.kind), ["start", "tool_start", "stop"]);
  assert.deepEqual(events.filter(event => event.kind.startsWith("subagent")).map(event => event.kind), ["subagent_start", "subagent_end"]);
  assert.equal(events.find(event => event.kind === "tool_start").tool, "read");
  assert.ok(events.every(event => event.session === "root" && !JSON.stringify(event).includes("private")));
});

test("v2 adapter forwards explicit outcomes and counts child sessions separately", async t => {
  const home = await mkdtemp(join(tmpdir(), "squirrel-plugin-"));
  const previousHome = process.env.HOME;
  const previousFetch = globalThis.fetch;
  t.after(async () => {
    process.env.HOME = previousHome;
    globalThis.fetch = previousFetch;
    await rm(home, { recursive: true, force: true });
  });
  process.env.HOME = home;
  await mkdir(join(home, ".agent-squirrel-16bit-desktop"));
  await writeFile(join(home, ".agent-squirrel-16bit-desktop", "bridge.json"), JSON.stringify({ port: 4321, token: "secret" }));
  const observed = [];
  globalThis.fetch = async (_url, options) => { observed.push(JSON.parse(options.body)); return { ok: true }; };
  const cleanup = plugin.setup({
    session: { get: async ({ sessionID }) => sessionID === "child" ? { parentID: "root" } : {} },
    event: { async *subscribe() {
      yield { type: "session.execution.started", id: "a", created: 1, data: { sessionID: "root" } };
      yield { type: "session.execution.succeeded", id: "b", created: 2, data: { sessionID: "root" } };
      yield { type: "session.execution.started", id: "c", created: 3, data: { sessionID: "child" } };
      yield { type: "session.execution.succeeded", id: "d", created: 4, data: { sessionID: "child" } };
    } },
  });
  for (let i = 0; i < 50 && observed.length < 4; i++) await new Promise(resolve => setTimeout(resolve, 10));
  assert.deepEqual(observed.map(event => event.kind), ["start", "success", "subagent_start", "subagent_end"]);
  assert.ok(observed.every(event => event.session === "root"));
  cleanup();
});
