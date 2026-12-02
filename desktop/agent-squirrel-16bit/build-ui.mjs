import { readFile, mkdir, writeFile } from "node:fs/promises";

const original = new URL("../../collections/extensions/canvas/agent-squirrel-16bit/squirrel.html", import.meta.url);
let html = await readFile(original, "utf8");
const desktopCss = await readFile(new URL("./desktop.css", import.meta.url), "utf8");
const desktopJs = await readFile(new URL("./desktop.js", import.meta.url), "utf8");
const seasons = (await readFile(new URL("../../collections/extensions/canvas/agent-squirrel-16bit/seasons.mjs", import.meta.url), "utf8")).replaceAll("export function", "function");
html = html.replace("</style>", `${desktopCss}\n</style>`);
html = html.replace('<p class="subtitle">', `<details class="integrations">
    <summary>Desktop integrations</summary>
    <p>Enable separately for normally launched sessions. Restart the CLI after enabling.</p>
    <div><button id="install-copilot" type="button">Enable Copilot CLI</button>
    <button id="remove-copilot" type="button">Remove Copilot CLI</button></div>
    <div><button id="install-opencode" type="button">Enable OpenCode</button>
    <button id="remove-opencode" type="button">Remove OpenCode</button></div>
    <p id="integration-message" role="status"></p>
  </details>
  <p class="subtitle">`);
html = html.replaceAll('fetch("/settings"', 'desktopFetch("/api/settings"');
html = html.replace(', "X-Squirrel-Token": document.querySelector(\'meta[name="squirrel-token"]\').content', '');
html = html.replace('<meta name="squirrel-token" content="__CANVAS_TOKEN__">', '');
html = html.replaceAll("Based on observable session activity.", "Observing enabled integrations when events are available.");
html = html.replace('source.onerror = () => { document.getElementById("connection").textContent = "Reconnecting to session activity…"; };',
  'source.onerror = () => { document.getElementById("connection").textContent = "Disconnected from local companion; reconnecting…"; };');
html = html.replace('  const helperParts =', `${seasons}\n${desktopJs}\n  const helperParts =`);
await mkdir(new URL("./dist/", import.meta.url), { recursive: true });
await writeFile(new URL("./dist/index.html", import.meta.url), html);
