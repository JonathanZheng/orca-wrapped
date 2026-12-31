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

If an agent runs it for you, the agent sees what the command prints: the path of the story, the names of any data it could not read and, for one year, what was left out. The path includes the folder the story was written to, so it usually holds your account name, and any name in a folder you pick with `--out`. That output goes to the agent's model provider like anything else the agent reads. The command does not print your numbers or project labels from Orca.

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

For the story of one year, name it: `/orca-wrapped 2026`, or ask for your "orca wrapped 2026".

### Install the command

This gives you an `orca-wrapped` command. The plugin in the Claude plugin directory holds instructions only and runs it, so install it if you added the plugin from there:

```bash
npm install -g https://github.com/JonathanZheng/orca-wrapped/archive/7386822be2bf9b9a98c139013b9612bf1d071071.tar.gz
```

The address names one commit, so you can [read the exact code](https://github.com/JonathanZheng/orca-wrapped/tree/7386822be2bf9b9a98c139013b9612bf1d071071) before you install it.

Run `orca-wrapped --demo` to check it. Remove it with `npm uninstall -g orca-wrapped`.

**Without installing anything**, from a copy of this repository:

```bash
node skills/orca-wrapped/scripts/wrapped.mjs
```

| Option | What it does |
| --- | --- |
| `--year <YYYY>` | Builds the story of one year, such as 2026 |
| `--demo` | Shows an example made from invented numbers |
| `--orca-dir <folder>` | Reads Orca's data from this folder |
| `--out <folder>` | Writes the files here instead |
| `--no-open` | Does not open the browser |

### One year

<img src="docs/screenshots/year-cover.jpeg" alt="The cover of the 2026 story, made from invented demo data" width="240">

`--year` takes a year from 2020 to the current one, and does not work with `--demo`. It cuts the year in your computer's time zone and writes `orca.wrapped.<year>.html` and `summary.<year>.json`, so years do not replace each other. Without it, the story covers everything Orca has recorded.

What Orca dates is filtered by date:

- an assignment or task counts in the year it started, with its full length and how it ended. Work still running at New Year also shows in the new year's pod chart
- daily token use follows the day Orca filed it under
- a session counts in the year it was last used

What Orca does not date closely enough is left out unless it surely belongs to the year, and the command says what it left out:

- agents spawned, agent time and pull request totals are kept only when all of them happened in that year, judged by the first event and by when Orca last wrote the file. A copy of Orca's folder made in a later year has a later time, so they are left out of it
- features, bots, SSH targets and devices are what you have now, so only the current year's story shows them, and only features first used in it
- messages that waited in line are kept only when every chat is from that year
- sessions that ran across two years are not counted in model switching or the worker share

## Where it works

It has been tried against Orca's data on macOS only. On Windows and Linux we have not confirmed where Orca keeps its data, so if it finds none, pass `--orca-dir`.

## Credits and licence

The idea and the story format follow [claude-wrapped](https://github.com/nateherkai/claude-wrapped) by Nate Herk. The code is under the [MIT licence](LICENSE). The fonts, Bricolage Grotesque and JetBrains Mono, are under the SIL Open Font License, included beside them.
