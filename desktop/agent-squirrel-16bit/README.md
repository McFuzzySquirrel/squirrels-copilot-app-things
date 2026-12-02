# Agent Squirrel 16-bit Desktop

A separate desktop companion for Windows, macOS and Linux. It reuses the [16-bit Copilot app squirrel](../../collections/extensions/canvas/agent-squirrel-16bit/), but runs outside the Copilot app.

## Build and run

Install Node.js, Rust and the [Tauri 2 platform prerequisites](https://v2.tauri.app/start/prerequisites/). Linux requires GTK 3 and WebKitGTK 4.1 development packages; Windows requires WebView2; macOS requires Xcode command-line tools. Then, from this directory:

```sh
npm ci
npm run dev
```

To build platform packages on the current operating system:

```sh
npm run build
```

Packages appear under `src-tauri/target/release/bundle/`. Build on each target OS; installers are not supplied in this repository. Linux floating and transparent windows depend on the display server and window manager.

## Use

Use **Float on desktop** for a compact, always-on-top window, or return to a normal window. Use **Transparent appearance** or **Seasonal appearance** to change the background. The title bar remains available to move or close the window. Integration and companion settings are available in normal mode. Petting, themes and reduced-motion behavior are retained.

Expand **Desktop integrations** and explicitly enable either or both integrations. They observe sessions started normally, not sessions launched by this app. Restart each CLI after changing its integration; sessions that have already started may not be observed. The app combines activity from observed root sessions. Activity is incomplete when the source does not expose a signal, the app was closed, or an event could not be delivered. Inactive session state expires after one hour without events.

The squirrel counts acorns only when it observes both the start and explicit success of an OpenCode execution through the newer OpenCode plugin API. Released OpenCode v1 idle events and Copilot CLI `agentStop` hooks do not reliably establish that a task succeeded, so they update activity but do **not** award acorns. Failed, interrupted and unobserved work is not counted. OpenCode v1 shows tool activity; available detail varies by source. Subagent and permission signals are not consistently available.

## Integrations and privacy

Enabling Copilot CLI writes `agent-squirrel-16bit-desktop.json` under `$COPILOT_HOME/hooks/`, or `~/.copilot/hooks/` by default. Windows hooks require PowerShell 7 or later. The hooks reference the current app executable and are designed not to block tools if it is unavailable; if the executable moves, remove the old hook and re-enable it. In particular, use a stable installation path rather than an ephemeral AppImage mount for this integration. Managed policy and sandbox restrictions may prevent hooks from running.

Enabling OpenCode writes `agent-squirrel-16bit-desktop.js` under `$OPENCODE_CONFIG_DIR/plugin/`, or `${XDG_CONFIG_HOME:-~/.config}/opencode/plugin/` by default. The integration uses the released v1 API or the newer server plugin API. Other users' configuration files and plugins are not modified. Existing files at these paths are never overwritten.

The integrations send only source, session ID, event ID, event type, timestamp and, when available, tool name to an authenticated loopback-only bridge. Prompts, tool arguments, tool results and file contents are not sent or stored. The bridge token and desktop settings are stored under `~/.agent-squirrel-16bit-desktop/`; on Unix, the directory is private to the user. Local processes running as the same user can access this data. No agent data is sent to a remote service by the squirrel.

Use the corresponding **Remove** buttons to remove integrations. For safety, the app refuses to remove a file that differs from the one it would install. If the executable moved or you edited a file, inspect and remove the named file manually. Restart the CLI after removal. Uninstalling the app alone does not remove integrations; remove them first. Delete `~/.agent-squirrel-16bit-desktop/` separately if you also want to remove desktop settings and acorns. Existing Copilot app extension data is unaffected.

## Development

```sh
npm test
cd src-tauri
cargo test
```

`npm run build:ui` generates the desktop UI from the original squirrel HTML and seasons code. `npm run build:icons` regenerates platform icons from its artwork.
