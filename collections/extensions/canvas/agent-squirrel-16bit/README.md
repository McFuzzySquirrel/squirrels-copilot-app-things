# Agent Squirrel 16-bit

A 16-bit-inspired version of [Agent Squirrel](../agent-squirrel/), with a redrawn squirrel, walking pose, seasonal outfits and activity icons.

![Animated showcase of activity icons, walking, subagents, petting and seasonal themes](screenshots/showcase.gif)

![The 16-bit-inspired squirrel in its eight seasonal themes](screenshots/themes.png)

![The squirrel displaying its activity icons](screenshots/activities.png)

## Install

In the GitHub Copilot app, ask Copilot to install the extension from this folder:

```text
https://github.com/McFuzzySquirrel/squirrels-copilot-app-things/tree/main/collections/extensions/canvas/agent-squirrel-16bit
```

Choose **user**, **project**, or **session** scope. The original and 16-bit versions have separate canvas IDs and can be installed together.

> [!NOTE]
> Extensions execute code locally. Review an extension before installing it.

## Use

Ask Copilot to **open Agent Squirrel 16-bit**. It reacts to observable session events, shows the current activity icon alongside its status message, snacks and walks while idle, and displays small helpers when subagents are running. Its walk includes alternating steps, a body bob and a swaying tail. Select the squirrel to pet it.

Seasonal backgrounds animate snow, leaves, petals, hearts and confetti, with twinkling New Year sparkles. Animation speed and reduced-motion preferences apply to the backgrounds too.

Expand **Companion settings** to adjust animation speed, choose a theme, set an optional birthday, or hide the legend. Reduced-motion system settings take precedence. Automatic themes follow the same dates as the [original](../agent-squirrel/#companion-settings).

This version keeps its preferences separately in `$COPILOT_HOME/extensions/agent-squirrel-16bit/artifacts/` and its session acorn collection in `files/agent-squirrel-16bit/`. It does not import the original's settings or acorns.

## Development

```sh
node --test activity.test.mjs storage.test.mjs
```
