import { test } from "node:test";
import { strict as assert } from "node:assert";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

test("Electron controls call same-origin integration APIs and native window actions", async () => {
  const script = await readFile(new URL("./desktop.js", import.meta.url), "utf8");
  const elements = new Map();
  const requests = [];
  const nativeCalls = [];
  const document = {
    body: { dataset: {} },
    getElementById(id) {
      if (!elements.has(id)) elements.set(id, {
        textContent: "",
        handlers: {},
        addEventListener(type, handler) { this.handlers[type] = handler; },
      });
      return elements.get(id);
    },
  };
  const fetch = async (url, options) => {
    requests.push({ url, options });
    return { ok: true, json: async () => ({ message: "integration enabled" }) };
  };
  let floating = false;
  let transparent = false;
  const squirrelDesktop = {
    getPreferences: async () => ({ floating, transparent }),
    toggleFloating: async () => {
      floating = !floating;
      nativeCalls.push("floating");
      return { floating, transparent };
    },
    toggleAppearance: async () => {
      transparent = !transparent;
      nativeCalls.push("appearance");
      return { floating, transparent };
    },
    minimize: () => nativeCalls.push("minimize"),
    close: () => nativeCalls.push("close"),
  };
  vm.runInNewContext(script, { document, fetch, console, window: { squirrelDesktop } });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(document.body.dataset.windowMode, "normal");
  assert.equal(document.body.dataset.appearance, "scene");
  await elements.get("install-copilot").handlers.click();
  assert.equal(requests[0].url, "/api/integration");
  assert.deepEqual(JSON.parse(requests[0].options.body), { source: "copilot", install: true });
  assert.equal(elements.get("integration-message").textContent, "integration enabled");
  await elements.get("window-mode").handlers.click();
  await elements.get("appearance").handlers.click();
  elements.get("window-minimize").handlers.click();
  elements.get("window-close").handlers.click();
  assert.equal(document.body.dataset.windowMode, "floating");
  assert.equal(document.body.dataset.appearance, "transparent");
  assert.deepEqual(nativeCalls, ["floating", "appearance", "minimize", "close"]);
});

test("generated Electron UI has transparent window controls and local HTTP APIs", async () => {
  const html = await readFile(new URL("./dist/index.html", import.meta.url), "utf8");
  assert.match(html, /\/api\/settings/);
  assert.match(html, /\/api\/integration/);
  assert.match(html, /window-mode/);
  assert.match(html, /window\.squirrelDesktop/);
  assert.match(html, /-webkit-app-region: drag/);
  assert.match(html, /Receiving events from/);
  assert.match(html, /state\.connectedSources/);
  assert.doesNotMatch(html, /DesktopEventSource|toggle_floating/);
  assert.doesNotMatch(html, /__CANVAS_TOKEN__/);
});
