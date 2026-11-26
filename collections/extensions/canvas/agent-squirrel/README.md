# Agent Squirrel

A pixel-art squirrel that reacts to your GitHub Copilot session. It searches, reads, works, checks results, and enjoys an acorn when idle.

| Taking a break | Searching |
| --- | --- |
| ![Agent Squirrel snacking on an acorn while waiting](screenshots/idle.png) | ![Agent Squirrel searching with a magnifying glass](screenshots/searching.png) |

These screenshots show example activity states.

## Install

In the GitHub Copilot app, ask Copilot to install the extension from this folder:

```text
https://github.com/McFuzzySquirrel/squirrels-copilot-app-things/tree/main/collections/extensions/canvas/agent-squirrel
```

Choose **user** scope to make it available across sessions on your computer, **project** scope to install it in a repository, or **session** scope for a temporary installation. The app reloads extensions after installation.

> [!NOTE]
> Extensions execute code locally. Review an extension before installing it.

## Use

Ask Copilot to **open Agent Squirrel**. Expand **What do the icons mean?** in the canvas to see the activity legend.

The squirrel responds to observable session events, not the agent's private reasoning. Activity categories are approximate: for example, shell commands containing `test` or `lint` are classified as checks. It shows an attention state when an observed tool or session error occurs.

## How it works

The extension subscribes to session events through the Copilot SDK and serves the canvas over a loopback-only HTTP server. The page receives activity updates through Server-Sent Events. It displays activity labels rather than tool arguments or results.

No separate SDK installation is needed: the Copilot runtime supplies it to the extension.

## Development

Run the activity-state tests with Node.js:

```sh
node --test activity.test.mjs
```

Reload extensions in the app after changing the extension files. Already-running sessions may need their own reload to pick up changes.
