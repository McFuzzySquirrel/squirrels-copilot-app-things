import { test } from "node:test";
import { strict as assert } from "node:assert";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

test("web controls call same-origin integration APIs", async () => {
  const script = await readFile(new URL("./desktop.js", import.meta.url), "utf8");
  const elements = new Map();
  const requests = [];
  const document = {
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
  vm.runInNewContext(script, { document, fetch, console });
  await elements.get("install-copilot").handlers.click();
  assert.equal(requests[0].url, "/api/integration");
  assert.deepEqual(JSON.parse(requests[0].options.body), { source: "copilot", install: true });
  assert.equal(elements.get("integration-message").textContent, "integration enabled");
});

test("generated web UI uses local HTTP APIs and has no native-window controls", async () => {
  const html = await readFile(new URL("./dist/index.html", import.meta.url), "utf8");
  assert.match(html, /\/api\/settings/);
  assert.match(html, /\/api\/integration/);
  assert.doesNotMatch(html, /__TAURI__|DesktopEventSource|window-mode|toggle_floating|src-tauri/);
  assert.doesNotMatch(html, /__CANVAS_TOKEN__/);
});
