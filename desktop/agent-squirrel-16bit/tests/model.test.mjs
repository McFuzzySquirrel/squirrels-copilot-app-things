import { test } from "node:test";
import { strict as assert } from "node:assert";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ActivityModel, CompanionStore, validateEvent } from "../dist-server/model.js";

function event(source, session, kind, id, timestamp, tool = "") {
  return { source, session, kind, id, timestamp, tool };
}

test("activity combines sessions and awards acorns only for observed OpenCode successes", () => {
  const model = new ActivityModel();
  assert.equal(model.observe(event("opencode", "a", "success", "early", 1)), false);
  model.observe(event("opencode", "a", "start", "start", 2));
  model.observe(event("copilot", "b", "start", "copilot", 3));
  assert.equal(model.observe(event("opencode", "a", "success", "success", 4)), true);
  assert.equal(model.observe(event("opencode", "a", "success", "success", 4)), false);
  assert.equal(model.status(1).activity, "thinking");
  model.observe(event("copilot", "b", "stop", "stop", 5));
  assert.equal(model.status(1).activity, "done");
});

test("validates event payloads and ignores stale completions", () => {
  assert.equal(validateEvent({ ...event("opencode", "a", "start", "a", 1), prompt: "secret" }), undefined);
  assert.equal(validateEvent(event("copilot", "a", "start", "a", Number.MAX_SAFE_INTEGER + 1)), undefined);
  const model = new ActivityModel();
  model.observe(event("opencode", "a", "start", "1", 2));
  model.observe(event("opencode", "a", "failure", "2", 4));
  assert.equal(model.observe(event("opencode", "a", "success", "3", 5)), false);
  assert.equal(model.status(0).activity, "error");
});

test("settings persist atomically and old desktop window preferences are discarded", async t => {
  const dir = await mkdtemp(join(tmpdir(), "squirrel-settings-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await writeFile(join(dir, "settings.json"), JSON.stringify({
    settings: { speed: "normal", showLegend: true, theme: "auto", birthday: "02-29", floating: true, transparent: true },
    acorns: 7,
  }));
  const store = await CompanionStore.load(dir);
  assert.deepEqual(store.getSettings(), {
    speed: "normal",
    showLegend: true,
    theme: "auto",
    birthday: "02-29",
    floating: true,
    transparent: true,
  });
  await assert.rejects(store.setSetting("birthday", "02-30"), /Invalid setting/);
  await store.setSetting("speed", "fast");
  assert.deepEqual(JSON.parse(await readFile(join(dir, "settings.json"), "utf8")), {
    settings: { speed: "fast", showLegend: true, theme: "auto", birthday: "02-29", floating: true, transparent: true },
    acorns: 7,
  });
});
