# Agent Squirrel 16-bit Desktop

A standalone desktop companion for Windows, macOS and Linux. It uses Electron and TypeScript, reuses the 16-bit squirrel artwork, and does not require Rust or the Copilot app.

## Run and build

Install Node.js 22 or newer. From this directory:

```sh
npm ci
npm run dev
```

To build an installer for the current operating system:

```sh
npm run dist
```

Installers are written under `release/`. Build on each target OS. Windows builds use NSIS; macOS builds use a DMG; Linux builds use AppImage and Debian packages. Windows and macOS installers are not code-signed by this project, so the OS may show its standard first-run warning.

## Use

Use **Float** for a compact always-on-top squirrel. **Glass** toggles the transparent appearance. The custom title bar can be dragged; its buttons minimize or close the window. Linux transparency depends on the compositor.

Open **Desktop integrations** and explicitly enable OpenCode and/or Copilot CLI. The app observes sessions started normally; it does not launch either CLI. Restart the CLI after enabling its integration. The status line names each CLI as soon as its first event reaches the bridge, so you can distinguish an enabled hook from a connected session. If it stays at “Waiting for activity,” verify the integration is enabled, restart the CLI, and keep the companion open.

The squirrel counts acorns only when it observes both the start and explicit success of an OpenCode execution through the newer OpenCode plugin API. Released OpenCode v1 idle events and Copilot CLI `agentStop` hooks do not reliably establish that a task succeeded, so they update activity but do **not** award acorns. Failed, interrupted and unobserved work is not counted. OpenCode v1 shows tool activity; available detail varies by source. Subagent and permission signals are not consistently available.

## Integrations and privacy

Enabling Copilot CLI writes `agent-squirrel-16bit-desktop.json` under `$COPILOT_HOME/hooks/`, or `~/.copilot/hooks/` by default. Windows uses a PowerShell hook that sends events directly to the local bridge without requiring Node.js. macOS and Linux use Node.js from `PATH` to run a small bundled helper; enabling that hook reports an error if Node.js cannot be found. The helpers live in the app's installation resources, so keep the app installed at its stable location while the integration is enabled. Restart the CLI after removing the hook.

Enabling OpenCode writes `agent-squirrel-16bit-desktop.js` under `$OPENCODE_CONFIG_DIR/plugin/`, or `${XDG_CONFIG_HOME:-~/.config}/opencode/plugin/` by default. The integration supports the released v1 plugin API and the newer server plugin API. Existing integration files are never overwritten.

The server binds only to `127.0.0.1` on an available port and uses a random token for integration events. Settings requests accept only the companion page's local origin. Activity, settings, acorns and bridge information are stored under `~/.agent-squirrel-16bit-desktop/`; on Unix, the directory is private to the user. Local processes running as the same user can access this data. Integrations send only source, session ID, event ID, event type, timestamp and, when available, tool name. Prompts, tool arguments, tool results and file contents are not sent or stored.

Use **Remove** to remove an integration. The app refuses to remove a configuration file that differs from the one it would install; inspect and remove modified files manually. Uninstalling the app alone does not remove integrations. Delete `~/.agent-squirrel-16bit-desktop/` separately to remove app settings and acorns. Existing Copilot app extension data is unaffected.

## Development

```sh
npm test
```

`npm run build:ui` generates the interface from the bundled squirrel artwork and seasonal themes. `npm run build:server` compiles the local bridge and integrations; `npm run build:electron` compiles Electron's main and preload scripts.
