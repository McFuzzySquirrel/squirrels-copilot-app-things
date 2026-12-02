import { test } from "node:test";
import { strict as assert } from "node:assert";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createCompanionServer } from "../dist-server/server.js";

test("local server protects settings and accepts authenticated loopback activity", async t => {
  const dir = await mkdtemp(join(tmpdir(), "squirrel-server-"));
  const webRoot = join(dir, "web");
  await mkdir(webRoot);
  await writeFile(join(webRoot, "index.html"), "<h1>Agent Squirrel</h1>");
  const app = await createCompanionServer({ dataDir: join(dir, "data"), webRoot });
  await assert.rejects(createCompanionServer({ dataDir: join(dir, "data"), webRoot }), /already running/);
  t.after(async () => {
    await app.close();
    await assert.rejects((await import("node:fs/promises")).readFile(join(dir, "data", "server.lock"), "utf8"), { code: "ENOENT" });
    await rm(dir, { recursive: true, force: true });
  });

  const page = await fetch(app.url);
  assert.equal(page.status, 200);
  assert.match(await page.text(), /Agent Squirrel/);
  assert.equal(page.headers.get("x-frame-options"), "DENY");
  assert.match(page.headers.get("content-security-policy"), /frame-ancestors 'none'/);

  const badOrigin = await fetch(`${app.url}/api/settings`, {
    method: "POST",
    headers: { Origin: "https://attacker.example", "Content-Type": "application/json" },
    body: JSON.stringify({ key: "speed", value: "fast" }),
  });
  assert.equal(badOrigin.status, 403);

  const settings = await fetch(`${app.url}/api/settings`, {
    method: "POST",
    headers: { Origin: app.url, "Content-Type": "application/json" },
    body: JSON.stringify({ key: "speed", value: "fast" }),
  });
  assert.equal(settings.status, 200);
  assert.equal((await settings.json()).speed, "fast");

  const bridge = await (await import("node:fs/promises")).readFile(join(dir, "data", "bridge.json"), "utf8");
  const { token } = JSON.parse(bridge);
  const event = { source: "opencode", session: "session-1", kind: "start", id: "event-1", timestamp: 1 };
  const denied = await fetch(`${app.url}/event`, {
    method: "POST",
    headers: { Origin: app.url, "X-Squirrel-Token": token, "Content-Type": "application/json" },
    body: JSON.stringify(event),
  });
  assert.equal(denied.status, 403);

  const accepted = await fetch(`${app.url}/event`, {
    method: "POST",
    headers: { "X-Squirrel-Token": "invalid", "Content-Type": "application/json" },
    body: JSON.stringify(event),
  });
  assert.equal(accepted.status, 403);

  const delivered = await fetch(`${app.url}/event`, {
    method: "POST",
    headers: { "X-Squirrel-Token": token, "Content-Type": "application/json" },
    body: JSON.stringify(event),
  });
  assert.equal(delivered.status, 204);
  const completed = await fetch(`${app.url}/event`, {
    method: "POST",
    headers: { "X-Squirrel-Token": token, "Content-Type": "application/json" },
    body: JSON.stringify({ ...event, kind: "success", id: "event-2", timestamp: 2 }),
  });
  assert.equal(completed.status, 204);

  const stream = await fetch(`${app.url}/events`);
  assert.match(stream.headers.get("content-type"), /text\/event-stream/);
  const reader = stream.body.getReader();
  const first = await reader.read();
  const status = new TextDecoder().decode(first.value);
  assert.match(status, /"activity":"done"/);
  assert.match(status, /"acorns":1/);
  assert.match(status, /"connectedSources":\["opencode"\]/);
  await reader.cancel();
});
