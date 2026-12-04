# Squirrel's Copilot App Things

A collection of reusable things I create for the GitHub Copilot app, for fun and mostly for experimentation.

## Table of Contents

- [About](#about)
- [Features](#features)
- [Tech Stack](#tech-stack)
- [Architecture](#architecture)
- [Project Structure](#project-structure)
- [Getting Started](#getting-started)
- [Configuration](#configuration)
- [Security](#security)
- [How to Contribute](#how-to-contribute)
- [What's Next](#whats-next)
- [License](#license)
- [Acknowledgements](#acknowledgements)
- [Author](#author)

## About

These canvas extensions add a pixel-art companion to a GitHub Copilot app session. They are experiments, so behavior may change as I explore.

## Features

| Thing | Type | Summary |
| --- | --- | --- |
| [Agent Squirrel](collections/extensions/canvas/agent-squirrel/) | Canvas extension | A pixel-art companion that reacts to agent activity, collects acorns, and dresses for the seasons. |
| [Agent Squirrel 16-bit](collections/extensions/canvas/agent-squirrel-16bit/) | Canvas extension | A separately installable squirrel with a scrolling forest, tree-climbing and seasonal pixel art. |

## Tech Stack

The extensions use JavaScript, HTML, CSS and SVG. The Copilot runtime supplies the extension SDK; Node.js runs the development tests.

## Architecture

Each extension listens for observable session events, serves its canvas on a loopback-only HTTP server, and sends activity updates to the page using Server-Sent Events. Preferences are stored per user and acorn counts per session.

## Project Structure

- `collections/extensions/canvas/agent-squirrel/` — original companion and its documentation.
- `collections/extensions/canvas/agent-squirrel-16bit/` — 16-bit companion and its documentation.

## Getting Started

In the GitHub Copilot app, ask Copilot to install an extension from the folder URL in its README, then ask it to open the companion. See [Agent Squirrel](collections/extensions/canvas/agent-squirrel/#install) or [Agent Squirrel 16-bit](collections/extensions/canvas/agent-squirrel-16bit/#install) for installation and usage.

Run both extensions' tests from the repository root with Node.js:

```sh
node --test collections/extensions/canvas/agent-squirrel/{activity,storage}.test.mjs collections/extensions/canvas/agent-squirrel-16bit/{activity,storage}.test.mjs
```

## Configuration

Use **Companion settings** in each canvas to control animation, themes and the legend. The 16-bit companion also supports a custom page background color. See the individual READMEs for settings, storage paths and theme dates.

## Security

Extensions execute code locally; review them before installing. The servers bind to loopback and the canvases display activity labels rather than tool arguments or results. No separate security reporting policy is included in this repository.

## How to Contribute

Make changes to the relevant extension, run its tests, and submit a pull request describing the change.

## What's Next

No roadmap is currently documented.

## License

No license file is currently included in this repository.

## Acknowledgements

The extensions use the GitHub Copilot extension SDK.

## Author

[McFuzzySquirrel](https://github.com/McFuzzySquirrel)
