import { readFile, mkdir, writeFile } from "node:fs/promises";

const original = new URL("../../collections/extensions/canvas/agent-squirrel-16bit/squirrel.html", import.meta.url);
let html = await readFile(original, "utf8");
const desktopCss = await readFile(new URL("./desktop.css", import.meta.url), "utf8");
const desktopJs = await readFile(new URL("./desktop.js", import.meta.url), "utf8");
const seasons = (await readFile(new URL("../../collections/extensions/canvas/agent-squirrel-16bit/seasons.mjs", import.meta.url), "utf8")).replaceAll("export function", "function");
html = html.replace("</style>", `${desktopCss}\n</style>`);
html = html.replace('<p class="subtitle">', `<div class="desktop-controls">
    <button id="window-mode" type="button">Float on desktop</button>
    <button id="appearance" type="button">Transparent appearance</button>
  </div>
<p id="desktop-error" role="alert"></p>
  <details class="integrations">
    <summary>Desktop integrations</summary>
    <p>Enable separately for normally launched sessions. Restart the CLI after enabling.</p>
    <div><button id="install-copilot" type="button">Enable Copilot CLI</button>
    <button id="remove-copilot" type="button">Remove Copilot CLI</button></div>
    <div><button id="install-opencode" type="button">Enable OpenCode</button>
    <button id="remove-opencode" type="button">Remove OpenCode</button></div>
    <p id="integration-message" role="status"></p>
  </details>
  <p class="subtitle">`);
html = html.replace('  const source = new EventSource("/events");', '  const source = new DesktopEventSource();');
html = html.replaceAll('fetch("/settings"', 'desktopFetch("/settings"');
html = html.replaceAll("Based on observable session activity.", "Observing enabled integrations when events are available.");
html = html.replace('source.onerror = () => { document.getElementById("connection").textContent = "Reconnecting to session activity…"; };',
  'source.onerror = event => { document.getElementById("connection").textContent = `Desktop companion error: ${event.message}`; };');
html = html.replace('  const helperParts =', `${seasons}\n${desktopJs}\n  const helperParts =`);
await mkdir(new URL("./dist/", import.meta.url), { recursive: true });
await writeFile(new URL("./dist/index.html", import.meta.url), html);
