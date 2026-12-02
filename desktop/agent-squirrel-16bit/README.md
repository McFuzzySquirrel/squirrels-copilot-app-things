# Agent Squirrel 16-bit Local Web App

A local web companion for Windows, macOS and Linux. It reuses the [16-bit Copilot app squirrel](../../collections/extensions/canvas/agent-squirrel-16bit/), but runs in your browser and does not require the Copilot app, Rust or Electron.

## Run it

Install Node.js 20 or newer. From this directory, run:

```sh
npm ci
npm run dev
```

The terminal prints a local URL such as `http://127.0.0.1:49152`. Open it in your browser and keep the terminal running while you use the companion. Press **Ctrl+C** to stop it. No data or page is hosted remotely.

`npm run build` generates the browser UI and compiles the TypeScript server. `npm start` starts the already-built app. This is a local web app rather than an installer; it uses a normal browser window and does not support native always-on-top or transparent windows.

## Use

Expand **Desktop integrations** and explicitly enable either or both integrations. They observe sessions started normally, not sessions launched by the squirrel. Restart each CLI after changing its integration; sessions that have already started may not be observed. The app combines activity from observed root sessions. Activity is incomplete when the source does not expose a signal, the app is stopped, or an event could not be delivered. Inactive session state expires after one hour without events.

The squirrel counts acorns only when it observes both the start and explicit success of an OpenCode execution through the newer OpenCode plugin API. Released OpenCode v1 idle events and Copilot CLI `agentStop` hooks do not reliably establish that a task succeeded, so they update activity but do **not** award acorns. Failed, interrupted and unobserved work is not counted. OpenCode v1 shows tool activity; available detail varies by source. Subagent and permission signals are not consistently available.

## Integrations and privacy

Enabling Copilot CLI writes `agent-squirrel-16bit-desktop.json` under `$COPILOT_HOME/hooks/`, or `~/.copilot/hooks/` by default. Windows hooks require PowerShell 7 or later. They use the Node.js executable and helper script from the current checkout; keep the project directory in place while the integration is enabled. If you move the project, remove the old hook and re-enable it. The generated wrappers are designed not to block tools if Node.js or the helper script is unavailable. Managed policy and sandbox restrictions may prevent hooks from running.

Enabling OpenCode writes `agent-squirrel-16bit-desktop.js` under `$OPENCODE_CONFIG_DIR/plugin/`, or `${XDG_CONFIG_HOME:-~/.config}/opencode/plugin/` by default. The integration uses the released v1 API or the newer server plugin API. Other users' configuration files and plugins are not modified. Existing files at these paths are never overwritten.

The server binds only to `127.0.0.1` on an available port and uses an unpredictable token for integration events. Browser settings requests are restricted to the local page origin. Settings, acorns and bridge information are stored under `~/.agent-squirrel-16bit-desktop/`; on Unix, the directory is private to the user. Local processes running as the same user can access this data. Integrations send only source, session ID, event ID, event type, timestamp and, when available, tool name. Prompts, tool arguments, tool results and file contents are not sent or stored.

Use the corresponding **Remove** buttons to remove integrations. For safety, the app refuses to remove a file that differs from the one it would install. If you moved or edited a file, inspect and remove it manually. Restart the CLI after removal. Delete `~/.agent-squirrel-16bit-desktop/` separately if you also want to remove desktop settings and acorns. Existing Copilot app extension data is unaffected.

## Development

```sh
npm test
```

`npm run build:ui` generates the page from the original squirrel HTML and seasons code. `npm run build:server` type-checks and compiles the local TypeScript server.
