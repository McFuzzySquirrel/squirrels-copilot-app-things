# Agent Squirrel

A pixel-art squirrel that reacts to your GitHub Copilot session. It searches, reads, works, checks results, and enjoys an acorn when idle.

![Animated showcase of Agent Squirrel's activity states, walking, helpers, petting, and seasonal themes](screenshots/showcase.gif)

| Taking a break | Searching | Subagents at work |
| --- | --- | --- |
| ![Agent Squirrel snacking on an acorn while waiting](screenshots/idle.png) | ![Agent Squirrel searching with a magnifying glass](screenshots/searching.png) | ![Agent Squirrel with three differently colored subagent squirrels](screenshots/subagents.png) |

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

The squirrel responds to observable session events, not the agent's private reasoning. It shows different icons for thinking, searching, reading, writing, testing, waiting for permission, working, and errors. While waiting or after finishing a task, it snacks on an acorn and occasionally takes a short walk. Seasonal themes add subtle animated scenery. Activity categories are approximate: for example, shell commands containing `test` or `lint` are classified as checks. The canvas also shows the number of parallel tool calls.

Select the squirrel to pet it and drop a few decorative acorns. They disappear and don't affect the collection. The squirrel collects an acorn for each observed, non-aborted task completion; the count is separate for each session and survives extension restarts.

When observable subagents are running, up to three differently colored little squirrels join in, blinking, twitching their tails, and occasionally walking. A count shows any extras. They leave when their run completes, fails, or is cancelled. Only runs observed since the extension started are shown, so reloading cannot recover already-running subagents.

### Companion settings

Expand **Companion settings** to adjust animation speed, hide the legend, choose a theme, or add an optional birthday as `MM-DD`. Reduced-motion system settings take precedence over the animation speed.

The default **Automatic** theme follows the computer's local date:

| Theme | Dates |
| --- | --- |
| New Year | December 31 and January 1 |
| Valentine's Day | February 14 |
| Easter | Seven days before Gregorian Easter through Easter Monday |
| Pride | June |
| Halloween | October |
| Christmas | December 1–26 |
| Birthday | The configured month and day, taking precedence over other themes |

Other dates use the classic theme. February 29 birthdays are shown only in leap years. Themes can also be selected manually.

Preferences are stored locally under `$COPILOT_HOME/extensions/agent-squirrel/artifacts/` (normally `~/.copilot/extensions/agent-squirrel/artifacts/`) and shared across sessions for this user. The optional birthday is stored as a month and day, without a year. Acorn counts are stored separately in each session workspace under `files/agent-squirrel/`.

## How it works

The extension subscribes to session events through the Copilot SDK and serves the canvas over a loopback-only HTTP server. The page receives activity updates through Server-Sent Events. It displays activity labels rather than tool arguments or results.

No separate SDK installation is needed: the Copilot runtime supplies it to the extension.

## Development

Run the activity and storage tests with Node.js:

```sh
node --test activity.test.mjs storage.test.mjs
```

New sessions load the updated extension; an already-running session can continue serving a cached version.
