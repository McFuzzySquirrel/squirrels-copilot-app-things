import { readFile, mkdir, writeFile } from "node:fs/promises";

const desktopCss = await readFile(new URL("./desktop.css", import.meta.url), "utf8");
const desktopJs = await readFile(new URL("./desktop.js", import.meta.url), "utf8");
const seasons = (await readFile(new URL("./assets/seasons.mjs", import.meta.url), "utf8")).replaceAll("export function", "function");
let html = await readFile(new URL("./assets/squirrel.html", import.meta.url), "utf8");
html = html.replace("</style>", `${desktopCss}\n</style>`);
html = html.replace('<body data-activity="idle">', `<body data-activity="idle">
<header class="window-titlebar">
  <span class="window-title">Agent Squirrel 16-bit</span>
  <div class="window-actions">
    <button id="window-mode" type="button" aria-label="Toggle always-on-top mode" title="Float on desktop">Float</button>
    <button id="appearance" type="button" aria-label="Toggle transparent appearance" title="Transparent appearance">Glass</button>
    <button id="window-minimize" type="button" aria-label="Minimize window" title="Minimize">−</button>
    <button id="window-close" type="button" aria-label="Close window" title="Close">×</button>
  </div>
</header>
`);
html = html.replace("<main>", '<main>\n  <p id="desktop-error" role="alert"></p>');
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
html = html.replace(
  'document.getElementById("connection").textContent = "Based on observable session activity.";',
  'document.getElementById("connection").textContent = state.connectedSources.length ? `Receiving events from ${state.connectedSources.join(" and ")}.` : "Waiting for activity from enabled CLI integrations.";'
);
html = html.replaceAll("Based on observable session activity.", "Waiting for activity from enabled CLI integrations.");
html = html.replace('source.onerror = () => { document.getElementById("connection").textContent = "Reconnecting to session activity…"; };',
  'source.onerror = () => { document.getElementById("connection").textContent = "Disconnected from local companion; reconnecting…"; };');
html = html.replace('  const helperParts =', `${seasons}\n${desktopJs}\n  const helperParts =`);
await mkdir(new URL("./dist/", import.meta.url), { recursive: true });
await writeFile(new URL("./dist/index.html", import.meta.url), html);
