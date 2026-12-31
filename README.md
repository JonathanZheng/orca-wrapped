# Orca Wrapped

[![CI](https://github.com/JonathanZheng/orca-wrapped/actions/workflows/test.yml/badge.svg?branch=main)](https://github.com/JonathanZheng/orca-wrapped/actions/workflows/test.yml)
[![codecov](https://codecov.io/gh/JonathanZheng/orca-wrapped/graph/badge.svg)](https://codecov.io/gh/JonathanZheng/orca-wrapped)

A Wrapped style recap of how you used [Orca](https://orca.dev), built from data on your own computer. Unofficial: it is not made or endorsed by the Orca team.

![Five screens from the story, made from invented demo data](docs/screenshots/story-page.jpeg)

## What you get

A story you tap through in your browser, with music and a guess the number quiz:

- how many agents you spawned and how long they worked
- your biggest pod: the most assignments open at once
- your top agents, models and projects, and where your tokens went
- your longest task, busiest day, how assignments ended and how late you work
- your Orca type, and a share card where you pick up to three numbers

A slide only appears when Orca has the data for it.

## Privacy

It only reads Orca's files. Nothing is uploaded, the author collects nothing, and the story page works offline.

If an agent runs it for you, the agent sees what the command prints: the path of the story and the names of any data it could not read. The path includes the folder the story was written to, so it usually holds your account name, and any name in a folder you pick with `--out`. That output goes to the agent's model provider like anything else the agent reads. The command does not print your numbers or project labels from Orca.

It writes `orca.wrapped.html` and `summary.json` to `~/orca-wrapped-report`. Both can hold the folder names of your projects, so look before you send either one to someone. The last slide saves the share card as an image, which never shows project names, or the whole story as one HTML file, which does. The demo writes `demo.wrapped.html` and `demo-summary.json`, so it never replaces your own story. The files stay on your computer until you delete them.

## Install

You need [Node](https://nodejs.org) 22.13 or later (on Node 23, 23.4 or later).

**Claude Code**, as a plugin:

```text
/plugin marketplace add JonathanZheng/orca-wrapped
/plugin install orca-wrapped@orca-wrapped
```

**Codex, Gemini CLI, OpenCode and Claude Code**, as a skill:

```bash
npx skills add JonathanZheng/orca-wrapped --skill orca-wrapped -g -a claude-code -a codex -a gemini-cli -a opencode
```

Name only the agents you use.

Installing is a one-time step. After it, every run reads your latest data, builds a new story and opens it:

| Where | What to type |
| --- | --- |
| Claude Code, installed as a skill | `/orca-wrapped` |
| Claude Code, installed as a plugin | `/orca-wrapped:orca-wrapped` |
| Codex | `$orca-wrapped` |
| Gemini CLI or OpenCode | ask for your "orca wrapped" |

### Install the command

This gives you an `orca-wrapped` command. The plugin in the Claude plugin directory holds instructions only and runs it, so install it if you added the plugin from there:

```bash
npm install -g https://github.com/JonathanZheng/orca-wrapped/archive/0e22b7c2275f928577cac09c08547214c8bccf2b.tar.gz
```

The address names one commit, so you can [read the exact code](https://github.com/JonathanZheng/orca-wrapped/tree/0e22b7c2275f928577cac09c08547214c8bccf2b) before you install it.

Run `orca-wrapped --demo` to check it. Remove it with `npm uninstall -g orca-wrapped`.

**Without installing anything**, from a copy of this repository:

```bash
node skills/orca-wrapped/scripts/wrapped.mjs
```

| Option | What it does |
| --- | --- |
| `--demo` | Shows an example made from invented numbers |
| `--orca-dir <folder>` | Reads Orca's data from this folder |
| `--out <folder>` | Writes the files here instead |
| `--no-open` | Does not open the browser |

## Where it works

It has been tried against Orca's data on macOS only. On Windows and Linux we have not confirmed where Orca keeps its data, so if it finds none, pass `--orca-dir`.

## Credits and licence

The idea and the story format follow [claude-wrapped](https://github.com/nateherkai/claude-wrapped) by Nate Herk. The code is under the [MIT licence](LICENSE). The fonts, Bricolage Grotesque and JetBrains Mono, are under the SIL Open Font License, included beside them.
