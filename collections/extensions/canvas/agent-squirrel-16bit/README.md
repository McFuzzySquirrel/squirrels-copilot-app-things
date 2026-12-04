# Agent Squirrel 16-bit

A 16-bit-inspired version of [Agent Squirrel](../agent-squirrel/), with a redrawn squirrel, walking pose, seasonal outfits and activity icons.

![Animated showcase of activity icons, walking, subagents, petting and seasonal themes](screenshots/showcase.gif)

![The 16-bit-inspired squirrel in its eight seasonal themes](screenshots/themes.png)

![The squirrel displaying its activity icons](screenshots/activities.png)

These images illustrate the companion and themes; they predate the current forest scene.

## Install

In the GitHub Copilot app, ask Copilot to install the extension from this folder:

```text
https://github.com/McFuzzySquirrel/squirrels-copilot-app-things/tree/main/collections/extensions/canvas/agent-squirrel-16bit
```

Choose **user**, **project**, or **session** scope. The original and 16-bit versions have separate canvas IDs and can be installed together.

> [!NOTE]
> Extensions execute code locally. Review an extension before installing it.

## Use

Ask Copilot to **open Agent Squirrel 16-bit**. The canvas is titled **Agent Squirrel** and reacts to observable session events, showing an activity icon and status message. It displays up to three small helpers when subagents are running, with a count for any extras. Only subagents observed since the extension started are shown.

When idle or finished, the squirrel snacks, walks through a scrolling pixel-art forest, turns to climb a tree, and naps beside a stash of acorns. It stays there until activity resumes or you select it to pet it; after petting, the idle sequence starts again. Waiting for permission is a separate activity, not a nap. The decorative acorns from petting or napping do not change the collection: one acorn is collected for each observed, non-aborted completed task.

Seasonal backgrounds animate snow, leaves, petals, hearts and confetti, with rising rockets and pixel-art fireworks for New Year. Animation speed and reduced-motion preferences apply to the backgrounds too.

Expand **Companion settings** to adjust animation speed, choose a theme or page background color, set an optional birthday in `MM-DD` format, or hide the legend. **Use app theme** restores the default page background. The background color does not replace the forest scenery. Reduced-motion system settings take precedence; setting speed to **Off** also disables the animations. Automatic themes follow the same dates as the [original](../agent-squirrel/#companion-settings).

This version keeps its preferences separately in `$COPILOT_HOME/extensions/agent-squirrel-16bit/artifacts/` and its session acorn collection in `files/agent-squirrel-16bit/`. It does not import the original's settings or acorns.

## How it works

The extension receives session events through the Copilot SDK and serves the canvas from a loopback-only HTTP server. The page receives activity updates through Server-Sent Events and shows activity labels rather than tool arguments or results. No separate SDK installation is needed.

## Development

Run from this directory with Node.js:

```sh
node --test activity.test.mjs storage.test.mjs
```
