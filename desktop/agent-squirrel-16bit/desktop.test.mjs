import { test } from "node:test";
import { strict as assert } from "node:assert";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

test("desktop controls restore and update floating and appearance state", async () => {
  const script = await readFile(new URL("./desktop.js", import.meta.url), "utf8");
  const elements = new Map();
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
  const invoke = async name => {
    if (name === "get_window_preferences") return { floating: true, transparent: true };
    if (name === "toggle_floating" || name === "toggle_appearance") return false;
    throw new Error(`Unexpected command ${name}`);
  };
  vm.runInNewContext(script, { document, window: { __TAURI__: { core: { invoke } } }, console });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(document.body.dataset.windowMode, "floating");
  assert.equal(document.body.dataset.appearance, "transparent");
  await elements.get("appearance").handlers.click();
  assert.equal(document.body.dataset.appearance, "scene");
  assert.equal(elements.get("appearance").textContent, "Transparent appearance");
  await elements.get("window-mode").handlers.click();
  assert.equal(document.body.dataset.windowMode, "normal");
  assert.equal(elements.get("window-mode").textContent, "Float on desktop");
});
