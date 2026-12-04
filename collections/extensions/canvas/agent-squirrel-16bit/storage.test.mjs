import { test } from "node:test";
import { strict as assert } from "node:assert";
import { mkdtempSync, rmSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Storage } from "./storage.mjs";
import { startServer } from "./server.mjs";
import { automaticTheme } from "./seasons.mjs";

test("keeps the original squirrel's session collection separate", t => {
    const root = mkdtempSync(join(tmpdir(), "squirrel-variant-test-"));
    t.after(() => rmSync(root, { recursive: true, force: true }));
    const original = join(root, "agent-squirrel", "acorns.json");
    mkdirSync(join(root, "agent-squirrel"));
    writeFileSync(original, JSON.stringify({ acorns: 7, pending: false }));
    const variant = new Storage(join(root, "variant-settings"), root);
    variant.observe({ type: "user.message" });
    variant.observe({ type: "session.idle", data: {} });
    assert.equal(variant.collection().acorns, 1);
    assert.deepEqual(JSON.parse(readFileSync(original, "utf8")), { acorns: 7, pending: false });
    assert.equal(variant.sessionFile, join(root, "agent-squirrel-16bit", "acorns.json"));
});

test("keeps settings shared and acorns separate and persistent per session", t => {
    const root = mkdtempSync(join(tmpdir(), "squirrel-test-"));
    t.after(() => rmSync(root, { recursive: true, force: true }));
    const global = join(root, "global");
    const first = new Storage(global, join(root, "session-1"));
    const second = new Storage(global, join(root, "session-2"));
    assert.deepEqual(first.settings(), { speed: "normal", showLegend: true, theme: "auto", birthday: "", background: "", activeTheme: automaticTheme() });
    first.setSetting("speed", "slow");
    second.setSetting("showLegend", false);
    assert.deepEqual(first.settings(), { speed: "slow", showLegend: false, theme: "auto", birthday: "", background: "", activeTheme: automaticTheme() });
    second.setSetting("theme", "halloween");
    assert.equal(first.settings().activeTheme, "halloween");
    assert.equal(first.settings().theme, "halloween");
    assert.throws(() => first.setSetting("theme", "invalid"), TypeError);
    first.setSetting("theme", "auto");
    assert.equal(second.settings().activeTheme, automaticTheme());
    first.setSetting("birthday", "02-29");
    assert.equal(second.settings().birthday, "02-29");
    assert.throws(() => first.setSetting("birthday", "02-30"), TypeError);
    assert.throws(() => first.setSetting("birthday", "2-29"), TypeError);
    first.setSetting("birthday", "");
    assert.equal(second.settings().birthday, "");
    assert.throws(() => first.setSetting("speed", "invalid"), TypeError);
    first.setSetting("background", "#aB12ef");
    assert.equal(second.settings().background, "#aB12ef");
    assert.throws(() => first.setSetting("background", "red"), TypeError);
    assert.throws(() => first.setSetting("background", "#123"), TypeError);
    second.setSetting("background", "");
    assert.equal(first.settings().background, "");
    first.observe({ type: "user.message" });
    first.observe({ type: "session.idle", data: {} });
    first.observe({ type: "session.idle", data: {} });
    assert.equal(new Storage(global, join(root, "session-1")).collection().acorns, 1);
    assert.equal(second.collection().acorns, 0);
    second.observe({ type: "user.message" });
    second.observe({ type: "session.idle", data: { aborted: true } });
    assert.equal(second.collection().acorns, 0);
    first.observe({ type: "assistant.turn_start" });
    first.observe({ type: "session.idle", data: { mode: "autopilot" } });
    assert.equal(first.collection().acorns, 1);
    const resumed = new Storage(global, join(root, "session-1"));
    resumed.observe({ type: "session.autopilot_stopped", data: { reason: "task_complete" } });
    resumed.observe({ type: "session.autopilot_stopped", data: { reason: "task_complete" } });
    assert.equal(first.collection().acorns, 2);
});

test("does not silently reset invalid saved data", t => {
    const root = mkdtempSync(join(tmpdir(), "squirrel-test-"));
    t.after(() => rmSync(root, { recursive: true, force: true }));
    mkdirSync(join(root, "global"));
    writeFileSync(join(root, "global", "speed.json"), '"invalid"');
    assert.throws(() => new Storage(join(root, "global"), root).settings(), /Invalid saved/);
    writeFileSync(join(root, "global", "speed.json"), '"normal"');
    writeFileSync(join(root, "global", "background.json"), '"not-a-color"');
    assert.throws(() => new Storage(join(root, "global"), root).settings(), /Invalid saved/);
});

test("settings endpoint validates token, input and persistence", async t => {
    const root = mkdtempSync(join(tmpdir(), "squirrel-test-"));
    const store = new Storage(join(root, "global"), join(root, "session"));
    const instance = await startServer('<meta content="__CANVAS_TOKEN__">', store, () => ({ activity: "idle" }), new Set());
    t.after(async () => {
        await new Promise(resolve => instance.server.close(resolve));
        rmSync(root, { recursive: true, force: true });
    });
    const html = await (await fetch(instance.url)).text();
    const token = html.match(/content="([a-f0-9]+)"/)[1];
    const post = (body, key = token) => fetch(`${instance.url}settings`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Squirrel-Token": key },
        body: JSON.stringify(body),
    });
    assert.equal((await post({ key: "speed", value: "fast" }, "wrong")).status, 403);
    assert.equal((await post({ key: "speed", value: "invalid" })).status, 400);
    assert.equal((await post({ key: "speed", value: "fast" })).status, 200);
    assert.equal((await (await fetch(`${instance.url}settings`)).json()).speed, "fast");
    assert.equal((await post({ key: "theme", value: "christmas" })).status, 200);
    assert.equal((await (await fetch(`${instance.url}settings`)).json()).activeTheme, "christmas");
    assert.equal((await post({ key: "birthday", value: "04-31" })).status, 400);
    assert.equal((await post({ key: "birthday", value: "04-30" })).status, 200);
    assert.equal((await (await fetch(`${instance.url}settings`)).json()).birthday, "04-30");
    assert.equal((await post({ key: "birthday", value: "" })).status, 200);
    assert.equal((await post({ key: "background", value: "#123456; color: red" })).status, 400);
    assert.equal((await post({ key: "background", value: "#123456" })).status, 200);
    assert.equal((await (await fetch(`${instance.url}settings`)).json()).background, "#123456");
    assert.equal((await post({ key: "background", value: "" })).status, 200);
});

test("new events and optional birthday follow local dates and birthday precedence", () => {
    const theme = (year, month, day, birthday = "") => automaticTheme(new Date(year, month - 1, day, 12), birthday);
    assert.equal(theme(2026, 12, 30), "classic");
    assert.equal(theme(2026, 12, 31), "newyear");
    assert.equal(theme(2027, 1, 1), "newyear");
    assert.equal(theme(2027, 1, 2), "classic");
    assert.equal(theme(2026, 2, 13), "classic");
    assert.equal(theme(2026, 2, 14), "valentines");
    assert.equal(theme(2026, 2, 15), "classic");
    assert.equal(theme(2026, 5, 31), "classic");
    assert.equal(theme(2026, 6, 1), "pride");
    assert.equal(theme(2026, 6, 30), "pride");
    assert.equal(theme(2026, 7, 1), "classic");
    assert.equal(theme(2026, 10, 31, "10-31"), "birthday");
    assert.equal(theme(2026, 2, 14, "02-14"), "birthday");
    assert.equal(theme(2024, 2, 29, "02-29"), "birthday");
    assert.equal(theme(2025, 2, 28, "02-29"), "classic");
    assert.equal(theme(2025, 3, 1, "02-29"), "classic");
});

test("automatic seasonal themes use local calendar dates and Easter boundaries", () => {
    const theme = (year, month, day) => automaticTheme(new Date(year, month - 1, day, 12));
    assert.equal(theme(2026, 9, 30), "classic");
    assert.equal(theme(2026, 10, 1), "halloween");
    assert.equal(theme(2026, 10, 31), "halloween");
    assert.equal(theme(2026, 11, 1), "classic");
    assert.equal(theme(2026, 12, 1), "christmas");
    assert.equal(theme(2026, 12, 26), "christmas");
    assert.equal(theme(2026, 12, 27), "classic");
    assert.equal(theme(2026, 3, 28), "classic");
    assert.equal(theme(2026, 3, 29), "easter");
    assert.equal(theme(2026, 4, 5), "easter");
    assert.equal(theme(2026, 4, 6), "easter");
    assert.equal(theme(2026, 4, 7), "classic");
    assert.equal(theme(2024, 3, 31), "easter");
    assert.equal(theme(2025, 4, 20), "easter");
    assert.equal(theme(2027, 3, 28), "easter");
});
